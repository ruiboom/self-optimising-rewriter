import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET() {
  const db = getDb();
  const inputs = db
    .prepare("SELECT * FROM test_inputs ORDER BY id ASC")
    .all();
  return NextResponse.json(inputs);
}

export async function POST(req: NextRequest) {
  const { input_text, category } = await req.json();
  if (!input_text) {
    return NextResponse.json({ error: "input_text required" }, { status: 400 });
  }
  const db = getDb();
  const result = db
    .prepare(
      "INSERT INTO test_inputs (input_text, category, is_default) VALUES (?, ?, 0)"
    )
    .run(input_text, category || "general");
  return NextResponse.json({ id: result.lastInsertRowid }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const { id } = await req.json();
  if (!id) {
    return NextResponse.json({ error: "id required" }, { status: 400 });
  }
  const db = getDb();
  db.prepare("DELETE FROM test_inputs WHERE id = ?").run(id);
  return NextResponse.json({ success: true });
}
