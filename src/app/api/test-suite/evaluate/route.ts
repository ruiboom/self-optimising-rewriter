import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { evaluateWithJudge } from "@/lib/claude";

export async function POST(req: NextRequest) {
  try {
    const { runId } = await req.json();
    if (!runId) {
      return NextResponse.json({ error: "runId required" }, { status: 400 });
    }

    const db = getDb();
    const run = db
      .prepare("SELECT * FROM test_runs WHERE id = ?")
      .get(runId) as { id: number; prompt_chain_snapshot: string } | undefined;

    if (!run) {
      return NextResponse.json(
        { error: "Test run not found" },
        { status: 404 }
      );
    }

    const results = db
      .prepare(
        "SELECT * FROM test_results WHERE run_id = ? ORDER BY id ASC"
      )
      .all(runId) as Array<{
      id: number;
      input_text: string;
      output_text: string;
    }>;

    const promptChain = JSON.parse(run.prompt_chain_snapshot) as string[];
    const pairs = results.map((r) => ({
      input_text: r.input_text,
      output_text: r.output_text,
    }));

    const scores = await evaluateWithJudge(pairs, promptChain);

    // Update results with scores
    const updateStmt = db.prepare(
      "UPDATE test_results SET adherence_score = ?, judge_reasoning = ? WHERE id = ?"
    );
    db.transaction(() => {
      for (const score of scores) {
        const result = results[score.index];
        if (result) {
          updateStmt.run(score.adherence_score, score.reasoning, result.id);
        }
      }
    })();

    db.prepare("UPDATE test_runs SET status = 'evaluated' WHERE id = ?").run(
      runId
    );

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Evaluation error:", error);
    return NextResponse.json(
      { error: "Failed to evaluate" },
      { status: 500 }
    );
  }
}
