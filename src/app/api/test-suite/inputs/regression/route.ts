import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function PUT(req: NextRequest) {
  try {
    const { ids, value } = await req.json() as { ids: number[]; value: boolean };
    if (!Array.isArray(ids)) {
      return NextResponse.json({ error: "ids array required" }, { status: 400 });
    }

    const db = getDb();
    const stmt = db.prepare("UPDATE test_inputs SET is_regression = ? WHERE id = ?");
    db.transaction(() => {
      for (const id of ids) {
        stmt.run(value ? 1 : 0, id);
      }
    })();

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Regression toggle error:", error);
    return NextResponse.json({ error: "Failed to update regression flags" }, { status: 500 });
  }
}
