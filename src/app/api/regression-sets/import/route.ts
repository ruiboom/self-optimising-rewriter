import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function POST() {
  try {
    const db = getDb();

    const regInputs = db
      .prepare(
        "SELECT input_text, category FROM test_inputs WHERE is_regression = 1 ORDER BY id ASC"
      )
      .all() as Array<{ input_text: string; category: string }>;

    if (regInputs.length === 0) {
      return NextResponse.json(
        { error: "No test inputs marked as regression" },
        { status: 400 }
      );
    }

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

    const result = db
      .prepare(
        "INSERT INTO regression_sets (version_label, status, inputs_json, source, source_description) VALUES (?, 'draft', ?, 'import', ?)"
      )
      .run(
        `rs-v${nextNum}`,
        JSON.stringify(regInputs),
        `Imported ${regInputs.length} inputs from test inputs`
      );

    const newSet = db
      .prepare("SELECT * FROM regression_sets WHERE id = ?")
      .get(result.lastInsertRowid);

    return NextResponse.json(newSet, { status: 201 });
  } catch (error) {
    console.error("Regression set import error:", error);
    return NextResponse.json({ error: "Failed to import regression set" }, { status: 500 });
  }
}
