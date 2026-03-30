import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { generateTestInputs } from "@/lib/claude";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { count = 100, persona = "" } = body as { count?: number; persona?: string };

    const clampedCount = Math.max(1, Math.min(500, count));

    const inputs = await generateTestInputs(clampedCount, persona);
    if (inputs.length === 0) {
      return NextResponse.json(
        { error: "Failed to generate inputs" },
        { status: 500 }
      );
    }

    const db = getDb();
    // Clear existing default inputs
    db.prepare("DELETE FROM test_inputs WHERE is_default = 1").run();

    const stmt = db.prepare(
      "INSERT INTO test_inputs (input_text, category, is_default) VALUES (?, ?, 1)"
    );
    const insertMany = db.transaction(
      (items: Array<{ input_text: string; category: string }>) => {
        for (const item of items) {
          stmt.run(item.input_text, item.category);
        }
      }
    );
    insertMany(inputs);

    return NextResponse.json({ count: inputs.length });
  } catch (error) {
    console.error("Generate test inputs error:", error);
    return NextResponse.json(
      { error: "Failed to generate test inputs" },
      { status: 500 }
    );
  }
}
