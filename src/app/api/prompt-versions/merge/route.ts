import { NextRequest, NextResponse } from "next/server";
import { mergeImplementationPrompts } from "@/lib/claude";

export async function POST(req: NextRequest) {
  try {
    const { recommendations } = await req.json() as {
      recommendations: Array<{ title: string; implementationPrompt: string }>;
    };

    if (!recommendations || recommendations.length === 0) {
      return NextResponse.json({ error: "At least one recommendation is required" }, { status: 400 });
    }

    if (recommendations.length === 1) {
      return NextResponse.json({ mergedPrompt: recommendations[0].implementationPrompt });
    }

    const mergedPrompt = await mergeImplementationPrompts(recommendations);
    return NextResponse.json({ mergedPrompt });
  } catch (error) {
    console.error("Merge error:", error);
    return NextResponse.json({ error: "Failed to merge recommendations" }, { status: 500 });
  }
}
