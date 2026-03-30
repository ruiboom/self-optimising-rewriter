import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET() {
  const db = getDb();
  const prompts = db
    .prepare("SELECT * FROM prompts ORDER BY position ASC")
    .all();
  return NextResponse.json(prompts);
}

export async function POST(req: NextRequest) {
  const { content } = await req.json();
  if (!content) {
    return NextResponse.json({ error: "content is required" }, { status: 400 });
  }

  const db = getDb();
  const maxPos = db
    .prepare("SELECT COALESCE(MAX(position), -1) as max FROM prompts")
    .get() as { max: number };

  const result = db
    .prepare("INSERT INTO prompts (content, position) VALUES (?, ?)")
    .run(content, maxPos.max + 1);

  return NextResponse.json({ id: result.lastInsertRowid }, { status: 201 });
}

export async function PUT(req: NextRequest) {
  const { prompts } = await req.json();
  if (!Array.isArray(prompts)) {
    return NextResponse.json(
      { error: "prompts array is required" },
      { status: 400 }
    );
  }

  const db = getDb();
  const updateStmt = db.prepare(
    "UPDATE prompts SET content = ?, position = ?, updated_at = datetime('now') WHERE id = ?"
  );
  const deleteStmt = db.prepare("DELETE FROM prompts WHERE id NOT IN (" + prompts.map(() => "?").join(",") + ")");

  db.transaction(() => {
    const ids = prompts.map((p: { id: number }) => p.id);
    if (ids.length > 0) {
      deleteStmt.run(...ids);
    } else {
      db.prepare("DELETE FROM prompts").run();
    }
    prompts.forEach(
      (p: { id: number; content: string; position: number }, i: number) => {
        if (p.id) {
          updateStmt.run(p.content, i, p.id);
        } else {
          db.prepare(
            "INSERT INTO prompts (content, position) VALUES (?, ?)"
          ).run(p.content, i);
        }
      }
    );

    // Sync live prompt_versions row
    const chain = prompts.map((p: { content: string }) => p.content);
    db.prepare(
      "UPDATE prompt_versions SET prompts_json = ? WHERE status = 'live'"
    ).run(JSON.stringify(chain));
  })();

  return NextResponse.json({ success: true });
}
