import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET() {
  const db = getDb();
  const runs = db
    .prepare(
      "SELECT * FROM automation_runs ORDER BY id DESC LIMIT 50"
    )
    .all();
  return NextResponse.json(runs);
}
