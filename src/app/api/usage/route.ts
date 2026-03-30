import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET() {
  const db = getDb();

  const totalRewrites = db
    .prepare("SELECT COUNT(*) as count FROM rewrites")
    .get() as { count: number };

  const recentRewrites = db
    .prepare(
      "SELECT id, original_text, rewritten_text, created_at FROM rewrites ORDER BY created_at DESC LIMIT 20"
    )
    .all();

  const thumbsUp = db
    .prepare("SELECT COUNT(*) as count FROM feedback WHERE type = 'up'")
    .get() as { count: number };

  const thumbsDown = db
    .prepare("SELECT COUNT(*) as count FROM feedback WHERE type = 'down'")
    .get() as { count: number };

  const totalFeedback = thumbsUp.count + thumbsDown.count;

  return NextResponse.json({
    totalRewrites: totalRewrites.count,
    recentRewrites,
    feedback: {
      thumbsUp: thumbsUp.count,
      thumbsDown: thumbsDown.count,
      total: totalFeedback,
      thumbsUpPct: totalFeedback > 0 ? Math.round((thumbsUp.count / totalFeedback) * 100) : 0,
      thumbsDownPct: totalFeedback > 0 ? Math.round((thumbsDown.count / totalFeedback) * 100) : 0,
    },
  });
}
