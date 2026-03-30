import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { analyseFeedback } from "@/lib/claude";
import { parseFile } from "@/lib/file-parsers";

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const pastedText = formData.get("text") as string | null;

    let feedbackText = "";

    if (file) {
      const buffer = Buffer.from(await file.arrayBuffer());
      feedbackText = await parseFile(buffer, file.name);
    } else if (pastedText) {
      feedbackText = pastedText;
    } else {
      return NextResponse.json(
        { error: "Either file or text is required" },
        { status: 400 }
      );
    }

    const db = getDb();
    const prompts = db
      .prepare("SELECT content FROM prompts ORDER BY position ASC")
      .all() as { content: string }[];
    const promptChain = prompts.map((p) => p.content);

    const result = await analyseFeedback(feedbackText, promptChain);

    return NextResponse.json(result);
  } catch (error) {
    console.error("Feedback analysis error:", error);
    return NextResponse.json(
      { error: "Failed to analyse feedback" },
      { status: 500 }
    );
  }
}
