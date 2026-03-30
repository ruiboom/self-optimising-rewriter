import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function POST(req: NextRequest) {
  const { versionId } = await req.json();
  const db = getDb();

  const version = db
    .prepare("SELECT * FROM prompt_versions WHERE id = ?")
    .get(versionId) as { id: number; status: string; prompts_json: string } | undefined;

  if (!version) {
    return NextResponse.json({ error: "Version not found" }, { status: 404 });
  }
  if (version.status !== "draft") {
    return NextResponse.json({ error: "Only draft versions can be promoted" }, { status: 400 });
  }

  const chain = JSON.parse(version.prompts_json) as string[];

  db.transaction(() => {
    // Archive current live
    db.prepare(
      "UPDATE prompt_versions SET status = 'archived', archived_at = datetime('now') WHERE status = 'live'"
    ).run();

    // Promote draft to live
    db.prepare("UPDATE prompt_versions SET status = 'live' WHERE id = ?").run(versionId);

    // Sync prompts table: delete all, re-insert from version
    db.prepare("DELETE FROM prompts").run();
    const insert = db.prepare("INSERT INTO prompts (content, position) VALUES (?, ?)");
    chain.forEach((content, i) => {
      insert.run(content, i);
    });
  })();

  return NextResponse.json({ success: true });
}
