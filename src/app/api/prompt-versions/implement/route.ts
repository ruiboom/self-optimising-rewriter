import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { applyImplementationPrompt } from "@/lib/claude";

export async function POST(req: NextRequest) {
  try {
    const { implementationPrompt, recommendationTitle } = await req.json();
    if (!implementationPrompt) {
      return NextResponse.json({ error: "implementationPrompt is required" }, { status: 400 });
    }

    const db = getDb();

    // Get live version
    const live = db
      .prepare("SELECT * FROM prompt_versions WHERE status = 'live'")
      .get() as { id: number; prompts_json: string; version_label: string } | undefined;

    if (!live) {
      return NextResponse.json({ error: "No live prompt version found" }, { status: 404 });
    }

    const currentChain = JSON.parse(live.prompts_json) as string[];

    // Call Claude to apply the implementation prompt
    const newChain = await applyImplementationPrompt(currentChain, implementationPrompt);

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
        "INSERT INTO prompt_versions (version_label, status, prompts_json, source, source_description) VALUES (?, 'draft', ?, 'feedback-implementation', ?)"
      )
      .run(newLabel, JSON.stringify(newChain), recommendationTitle || "Feedback recommendation");

    const newVersion = db
      .prepare("SELECT * FROM prompt_versions WHERE id = ?")
      .get(result.lastInsertRowid);

    return NextResponse.json(newVersion, { status: 201 });
  } catch (error) {
    console.error("Implement error:", error);
    return NextResponse.json({ error: "Failed to implement recommendation" }, { status: 500 });
  }
}
