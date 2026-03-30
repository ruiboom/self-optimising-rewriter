import { NextResponse } from "next/server";
import { runAutomationPipeline } from "@/lib/automation";

export const maxDuration = 300;

export async function POST() {
  try {
    const result = await runAutomationPipeline();
    return NextResponse.json(result);
  } catch (error) {
    console.error("Automation run error:", error);
    return NextResponse.json(
      { error: "Failed to run automation pipeline" },
      { status: 500 }
    );
  }
}
