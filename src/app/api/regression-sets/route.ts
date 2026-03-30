import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

interface RegressionSetRow {
  id: number;
  version_label: string;
  status: string;
  inputs_json: string;
  source: string;
  source_description: string;
  created_at: string;
  archived_at: string | null;
}

export async function GET(req: NextRequest) {
  const db = getDb();
  const status = req.nextUrl.searchParams.get("status");

  let sets: RegressionSetRow[];
  if (status) {
    sets = db
      .prepare("SELECT * FROM regression_sets WHERE status = ? ORDER BY id DESC")
      .all(status) as RegressionSetRow[];
  } else {
    sets = db
      .prepare("SELECT * FROM regression_sets ORDER BY id DESC")
      .all() as RegressionSetRow[];
  }

  return NextResponse.json(
    sets.map((s) => ({
      ...s,
      inputs: JSON.parse(s.inputs_json),
      input_count: JSON.parse(s.inputs_json).length,
    }))
  );
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { fromSetId } = body as { fromSetId?: number };

    const db = getDb();

    // Archive existing draft
    db.prepare(
      "UPDATE regression_sets SET status = 'archived', archived_at = datetime('now') WHERE status = 'draft'"
    ).run();

    // Auto-increment version label
    const maxLabel = db
      .prepare("SELECT version_label FROM regression_sets ORDER BY id DESC LIMIT 1")
      .get() as { version_label: string } | undefined;
    const nextNum = maxLabel
      ? parseInt(maxLabel.version_label.replace("rs-v", ""), 10) + 1
      : 1;
    const newLabel = `rs-v${nextNum}`;

    let inputsJson = "[]";
    let source = "manual";
    let sourceDesc = "Created manually";

    if (fromSetId) {
      const sourceSet = db
        .prepare("SELECT * FROM regression_sets WHERE id = ?")
        .get(fromSetId) as RegressionSetRow | undefined;
      if (sourceSet) {
        inputsJson = sourceSet.inputs_json;
        source = "cloned";
        sourceDesc = `Cloned from ${sourceSet.version_label}`;
      }
    }

    const result = db
      .prepare(
        "INSERT INTO regression_sets (version_label, status, inputs_json, source, source_description) VALUES (?, 'draft', ?, ?, ?)"
      )
      .run(newLabel, inputsJson, source, sourceDesc);

    const newSet = db
      .prepare("SELECT * FROM regression_sets WHERE id = ?")
      .get(result.lastInsertRowid) as RegressionSetRow;

    return NextResponse.json(
      {
        ...newSet,
        inputs: JSON.parse(newSet.inputs_json),
        input_count: JSON.parse(newSet.inputs_json).length,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Regression set create error:", error);
    return NextResponse.json({ error: "Failed to create regression set" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const { id, inputs_json } = await req.json() as {
      id: number;
      inputs_json: Array<{ input_text: string; category: string }>;
    };

    if (!id || !inputs_json) {
      return NextResponse.json({ error: "id and inputs_json required" }, { status: 400 });
    }

    const db = getDb();
    const set = db
      .prepare("SELECT * FROM regression_sets WHERE id = ?")
      .get(id) as RegressionSetRow | undefined;

    if (!set) {
      return NextResponse.json({ error: "Set not found" }, { status: 404 });
    }
    if (set.status !== "draft") {
      return NextResponse.json({ error: "Only draft sets can be edited" }, { status: 400 });
    }

    db.prepare("UPDATE regression_sets SET inputs_json = ? WHERE id = ?").run(
      JSON.stringify(inputs_json),
      id
    );

    const updated = db
      .prepare("SELECT * FROM regression_sets WHERE id = ?")
      .get(id) as RegressionSetRow;

    return NextResponse.json({
      ...updated,
      inputs: JSON.parse(updated.inputs_json),
      input_count: JSON.parse(updated.inputs_json).length,
    });
  } catch (error) {
    console.error("Regression set update error:", error);
    return NextResponse.json({ error: "Failed to update regression set" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { id } = await req.json();
    const db = getDb();

    const set = db
      .prepare("SELECT * FROM regression_sets WHERE id = ?")
      .get(id) as RegressionSetRow | undefined;

    if (!set) {
      return NextResponse.json({ error: "Set not found" }, { status: 404 });
    }
    if (set.status !== "draft") {
      return NextResponse.json({ error: "Only draft sets can be discarded" }, { status: 400 });
    }

    db.prepare(
      "UPDATE regression_sets SET status = 'archived', archived_at = datetime('now') WHERE id = ?"
    ).run(id);

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Regression set delete error:", error);
    return NextResponse.json({ error: "Failed to discard regression set" }, { status: 500 });
  }
}
