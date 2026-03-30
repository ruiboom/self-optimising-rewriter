import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const db = getDb();
  const update = db
    .prepare("SELECT full_report FROM automation_updates WHERE id = ?")
    .get(Number(id)) as { full_report: string } | undefined;

  if (!update) {
    return NextResponse.json({ error: "Update not found" }, { status: 404 });
  }

  return new NextResponse(update.full_report, {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="automation-update-${id}.json"`,
    },
  });
}
