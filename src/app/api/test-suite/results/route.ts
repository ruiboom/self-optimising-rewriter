import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET(req: NextRequest) {
  const runId = req.nextUrl.searchParams.get("runId");

  const db = getDb();

  if (runId) {
    const run = db.prepare("SELECT * FROM test_runs WHERE id = ?").get(runId);
    const results = db
      .prepare("SELECT * FROM test_results WHERE run_id = ? ORDER BY id ASC")
      .all(runId);
    return NextResponse.json({ run, results });
  }

  // Filter by versionId if provided
  const versionId = req.nextUrl.searchParams.get("versionId");
  if (versionId) {
    const runs = db
      .prepare(
        `SELECT tr.*, pv.version_label FROM test_runs tr
         LEFT JOIN prompt_versions pv ON tr.version_id = pv.id
         WHERE tr.version_id = ? ORDER BY tr.created_at DESC`
      )
      .all(versionId);
    return NextResponse.json({ runs });
  }

  // Return all runs with version labels
  const runs = db
    .prepare(
      `SELECT tr.*, pv.version_label FROM test_runs tr
       LEFT JOIN prompt_versions pv ON tr.version_id = pv.id
       ORDER BY tr.created_at DESC`
    )
    .all();
  return NextResponse.json({ runs });
}
