import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

interface PromptVersion {
  id: number;
  version_label: string;
  status: string;
  prompts_json: string;
  source: string;
  source_description: string;
  created_at: string;
  archived_at: string | null;
}

export async function GET(req: NextRequest) {
  const db = getDb();
  const status = req.nextUrl.searchParams.get("status");

  let versions: PromptVersion[];
  if (status) {
    versions = db
      .prepare("SELECT * FROM prompt_versions WHERE status = ? ORDER BY created_at DESC")
      .all(status) as PromptVersion[];
  } else {
    versions = db
      .prepare("SELECT * FROM prompt_versions ORDER BY created_at DESC")
      .all() as PromptVersion[];
  }

  // Attach test run summaries per version
  const result = versions.map((v) => {
    const runs = db
      .prepare(
        `SELECT tr.id, tr.status,
          (SELECT AVG(adherence_score) FROM test_results WHERE run_id = tr.id AND adherence_score IS NOT NULL) as avg_score,
          (SELECT COUNT(*) FROM test_results WHERE run_id = tr.id) as result_count
        FROM test_runs tr WHERE tr.version_id = ? ORDER BY tr.created_at DESC`
      )
      .all(v.id) as Array<{ id: number; status: string; avg_score: number | null; result_count: number }>;

    return {
      ...v,
      prompts_json: JSON.parse(v.prompts_json),
      testRuns: runs,
    };
  });

  return NextResponse.json(result);
}

export async function POST(req: NextRequest) {
  const { fromVersionId } = await req.json();
  const db = getDb();

  const source = db
    .prepare("SELECT * FROM prompt_versions WHERE id = ?")
    .get(fromVersionId) as PromptVersion | undefined;

  if (!source) {
    return NextResponse.json({ error: "Source version not found" }, { status: 404 });
  }

  // Archive existing draft if any
  db.prepare(
    "UPDATE prompt_versions SET status = 'archived', archived_at = datetime('now') WHERE status = 'draft'"
  ).run();

  // Auto-increment version label
  const maxLabel = db
    .prepare("SELECT version_label FROM prompt_versions ORDER BY id DESC LIMIT 1")
    .get() as { version_label: string } | undefined;
  const nextNum = maxLabel ? parseInt(maxLabel.version_label.replace("v", ""), 10) + 1 : 1;
  const newLabel = `v${nextNum}`;

  const result = db
    .prepare(
      "INSERT INTO prompt_versions (version_label, status, prompts_json, source, source_description) VALUES (?, 'draft', ?, 'manual', ?)"
    )
    .run(newLabel, source.prompts_json, `Created from ${source.version_label}`);

  const newVersion = db
    .prepare("SELECT * FROM prompt_versions WHERE id = ?")
    .get(result.lastInsertRowid) as PromptVersion;

  return NextResponse.json({ ...newVersion, prompts_json: JSON.parse(newVersion.prompts_json) }, { status: 201 });
}

export async function PUT(req: NextRequest) {
  const { id, prompts_json } = await req.json();
  if (!id || !Array.isArray(prompts_json)) {
    return NextResponse.json({ error: "id and prompts_json array are required" }, { status: 400 });
  }

  const db = getDb();
  const version = db
    .prepare("SELECT * FROM prompt_versions WHERE id = ?")
    .get(id) as PromptVersion | undefined;

  if (!version) {
    return NextResponse.json({ error: "Version not found" }, { status: 404 });
  }
  if (version.status !== "draft") {
    return NextResponse.json({ error: "Only draft versions can be edited" }, { status: 400 });
  }

  db.prepare("UPDATE prompt_versions SET prompts_json = ? WHERE id = ?").run(
    JSON.stringify(prompts_json),
    id
  );

  return NextResponse.json({ success: true });
}

export async function DELETE(req: NextRequest) {
  const { id } = await req.json();
  const db = getDb();

  const version = db
    .prepare("SELECT * FROM prompt_versions WHERE id = ?")
    .get(id) as PromptVersion | undefined;

  if (!version) {
    return NextResponse.json({ error: "Version not found" }, { status: 404 });
  }
  if (version.status !== "draft") {
    return NextResponse.json({ error: "Only draft versions can be discarded" }, { status: 400 });
  }

  db.prepare(
    "UPDATE prompt_versions SET status = 'archived', archived_at = datetime('now') WHERE id = ?"
  ).run(id);

  return NextResponse.json({ success: true });
}
