import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET(req: NextRequest) {
  const db = getDb();
  const type = req.nextUrl.searchParams.get("type");
  const from = req.nextUrl.searchParams.get("from");
  const to = req.nextUrl.searchParams.get("to");

  let query = `
    SELECT f.id, f.rewrite_id, f.type, f.comment, f.created_at,
           r.original_text, r.rewritten_text
    FROM feedback f
    LEFT JOIN rewrites r ON r.id = f.rewrite_id
    WHERE 1=1
  `;
  const params: (string | number)[] = [];

  if (type && (type === "up" || type === "down")) {
    query += " AND f.type = ?";
    params.push(type);
  }
  if (from) {
    query += " AND f.created_at >= ?";
    params.push(from);
  }
  if (to) {
    query += " AND f.created_at <= ?";
    params.push(to + "T23:59:59");
  }

  query += " ORDER BY f.created_at DESC";

  const rows = db.prepare(query).all(...params);
  return NextResponse.json(rows);
}

export async function POST(req: NextRequest) {
  const { rewrite_id, type, comment } = await req.json();
  if (!rewrite_id || !["up", "down"].includes(type)) {
    return NextResponse.json(
      { error: "rewrite_id and type (up/down) required" },
      { status: 400 }
    );
  }

  const db = getDb();
  db.prepare(
    "INSERT INTO feedback (rewrite_id, type, comment) VALUES (?, ?, ?)"
  ).run(rewrite_id, type, comment || "");

  return NextResponse.json({ success: true });
}
