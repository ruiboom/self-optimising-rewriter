import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { rewriteText } from "@/lib/claude";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { versionId } = body as { versionId?: number };

    const db = getDb();
    const inputs = db
      .prepare("SELECT * FROM test_inputs ORDER BY id ASC")
      .all() as Array<{ id: number; input_text: string }>;

    if (inputs.length === 0) {
      return NextResponse.json(
        { error: "No test inputs found. Generate or add inputs first." },
        { status: 400 }
      );
    }

    let promptChain: string[];
    let resolvedVersionId: number | null = null;

    if (versionId) {
      const version = db
        .prepare("SELECT * FROM prompt_versions WHERE id = ?")
        .get(versionId) as { id: number; prompts_json: string } | undefined;
      if (!version) {
        return NextResponse.json({ error: "Version not found" }, { status: 404 });
      }
      promptChain = JSON.parse(version.prompts_json);
      resolvedVersionId = version.id;
    } else {
      const prompts = db
        .prepare("SELECT content FROM prompts ORDER BY position ASC")
        .all() as { content: string }[];
      promptChain = prompts.map((p) => p.content);
    }

    // Create test run
    const run = db
      .prepare(
        "INSERT INTO test_runs (prompt_chain_snapshot, status, version_id) VALUES (?, 'running', ?)"
      )
      .run(JSON.stringify(promptChain), resolvedVersionId);
    const runId = run.lastInsertRowid as number;

    // Process inputs (in batches of 5 for concurrency)
    const batchSize = 5;
    for (let i = 0; i < inputs.length; i += batchSize) {
      const batch = inputs.slice(i, i + batchSize);
      const results = await Promise.all(
        batch.map(async (input) => {
          try {
            const output = await rewriteText(input.input_text, promptChain);
            return { input, output };
          } catch {
            return { input, output: "[ERROR: Failed to rewrite]" };
          }
        })
      );

      const stmt = db.prepare(
        "INSERT INTO test_results (run_id, input_id, input_text, output_text) VALUES (?, ?, ?, ?)"
      );
      for (const r of results) {
        stmt.run(runId, r.input.id, r.input.input_text, r.output);
      }
    }

    db.prepare("UPDATE test_runs SET status = 'completed' WHERE id = ?").run(
      runId
    );

    return NextResponse.json({ runId });
  } catch (error) {
    console.error("Test run error:", error);
    return NextResponse.json(
      { error: "Failed to run tests" },
      { status: 500 }
    );
  }
}
