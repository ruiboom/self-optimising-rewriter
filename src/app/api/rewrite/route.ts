import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { rewriteText } from "@/lib/claude";

export async function POST(req: NextRequest) {
  try {
    const { text } = await req.json();
    if (!text || typeof text !== "string") {
      return NextResponse.json({ error: "text is required" }, { status: 400 });
    }

    const db = getDb();
    const prompts = db
      .prepare("SELECT content FROM prompts ORDER BY position ASC")
      .all() as { content: string }[];

    const promptChain = prompts.map((p) => p.content);
    if (promptChain.length === 0) {
      return NextResponse.json(
        { error: "No prompts configured" },
        { status: 400 }
      );
    }

    const rewritten = await rewriteText(text, promptChain);

    const result = db
      .prepare(
        "INSERT INTO rewrites (original_text, rewritten_text, prompt_chain_snapshot) VALUES (?, ?, ?)"
      )
      .run(text, rewritten, JSON.stringify(promptChain));

    return NextResponse.json({
      id: result.lastInsertRowid,
      original: text,
      rewritten,
    });
  } catch (error) {
    console.error("Rewrite error:", error);
    return NextResponse.json(
      { error: "Failed to rewrite text" },
      { status: 500 }
    );
  }
}
