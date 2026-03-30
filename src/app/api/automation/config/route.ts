import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

function calculateNextRun(frequency: string, from: Date = new Date()): string | null {
  if (frequency === "disabled") return null;
  const next = new Date(from);
  switch (frequency) {
    case "daily":
      next.setDate(next.getDate() + 1);
      break;
    case "weekly":
      next.setDate(next.getDate() + 7);
      break;
    case "fortnightly":
      next.setDate(next.getDate() + 14);
      break;
    case "monthly":
      next.setMonth(next.getMonth() + 1);
      break;
  }
  return next.toISOString().replace("T", " ").slice(0, 19);
}

export async function GET() {
  const db = getDb();
  const config = db.prepare("SELECT * FROM automation_config WHERE id = 1").get();
  return NextResponse.json(config);
}

export async function PUT(req: NextRequest) {
  try {
    const body = await req.json();
    const { frequency, tolerance } = body as { frequency?: string; tolerance?: number };

    const db = getDb();
    const current = db.prepare("SELECT * FROM automation_config WHERE id = 1").get() as {
      frequency: string;
      tolerance: number;
    };

    const newFrequency = frequency ?? current.frequency;
    const newTolerance = tolerance ?? current.tolerance;
    const nextRun = calculateNextRun(newFrequency);

    db.prepare(
      "UPDATE automation_config SET frequency = ?, tolerance = ?, next_run_at = ?, updated_at = datetime('now') WHERE id = 1"
    ).run(newFrequency, newTolerance, nextRun);

    const updated = db.prepare("SELECT * FROM automation_config WHERE id = 1").get();
    return NextResponse.json(updated);
  } catch (error) {
    console.error("Automation config error:", error);
    return NextResponse.json({ error: "Failed to update config" }, { status: 500 });
  }
}
