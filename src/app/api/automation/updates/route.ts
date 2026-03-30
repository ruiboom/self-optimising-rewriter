import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET() {
  const db = getDb();
  const updates = db
    .prepare(
      `SELECT u.*,
        old_v.version_label as old_version_label,
        new_v.version_label as new_version_label
      FROM automation_updates u
      LEFT JOIN prompt_versions old_v ON u.old_version_id = old_v.id
      LEFT JOIN prompt_versions new_v ON u.new_version_id = new_v.id
      ORDER BY u.id DESC LIMIT 50`
    )
    .all();
  return NextResponse.json(updates);
}
