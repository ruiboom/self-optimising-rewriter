import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function POST(req: NextRequest) {
  try {
    const { setId } = await req.json();
    const db = getDb();

    const set = db
      .prepare("SELECT * FROM regression_sets WHERE id = ?")
      .get(setId) as { id: number; status: string } | undefined;

    if (!set) {
      return NextResponse.json({ error: "Set not found" }, { status: 404 });
    }
    if (set.status !== "draft") {
      return NextResponse.json({ error: "Only draft sets can be promoted" }, { status: 400 });
    }

    db.transaction(() => {
      // Archive current live
      db.prepare(
        "UPDATE regression_sets SET status = 'archived', archived_at = datetime('now') WHERE status = 'live'"
      ).run();
      // Promote draft to live
      db.prepare("UPDATE regression_sets SET status = 'live' WHERE id = ?").run(setId);
    })();

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Regression set promote error:", error);
    return NextResponse.json({ error: "Failed to promote regression set" }, { status: 500 });
  }
}
