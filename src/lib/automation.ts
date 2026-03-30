import { getDb } from "@/lib/db";
import {
  analyseFeedback,
  applyImplementationPrompt,
  rewriteText,
  evaluateWithJudge,
  generateImprovementSummary,
} from "@/lib/claude";

interface AutomationResult {
  runId: number;
  outcome: "promoted" | "not_promoted" | "no_feedback" | "no_regression_inputs" | "failed";
  outcomeReason: string;
  error?: string;
}

function updateRunStatus(runId: number, status: string) {
  const db = getDb();
  db.prepare("UPDATE automation_runs SET status = ? WHERE id = ?").run(status, runId);
}

function calculateNextRun(frequency: string): string | null {
  if (frequency === "disabled") return null;
  const next = new Date();
  switch (frequency) {
    case "daily": next.setDate(next.getDate() + 1); break;
    case "weekly": next.setDate(next.getDate() + 7); break;
    case "fortnightly": next.setDate(next.getDate() + 14); break;
    case "monthly": next.setMonth(next.getMonth() + 1); break;
  }
  return next.toISOString().replace("T", " ").slice(0, 19);
}

export async function runAutomationPipeline(): Promise<AutomationResult> {
  const db = getDb();

  // Create run record
  const run = db
    .prepare("INSERT INTO automation_runs (status, started_at) VALUES ('running', datetime('now'))")
    .run();
  const runId = run.lastInsertRowid as number;

  try {
    // Step 1: Check for unanalysed feedback
    updateRunStatus(runId, "analysing_feedback");
    const feedbackRows = db
      .prepare(`
        SELECT f.id, f.type, f.comment, r.original_text, r.rewritten_text
        FROM feedback f
        JOIN rewrites r ON f.rewrite_id = r.id
        WHERE f.analysed_at IS NULL AND f.comment != ''
        ORDER BY f.created_at ASC
      `)
      .all() as Array<{
      id: number;
      type: string;
      comment: string;
      original_text: string;
      rewritten_text: string;
    }>;

    if (feedbackRows.length === 0) {
      db.prepare(
        "UPDATE automation_runs SET status = 'completed', outcome = 'no_feedback', outcome_reason = 'No unanalysed feedback with comments found', feedback_count = 0, completed_at = datetime('now') WHERE id = ?"
      ).run(runId);
      updateSchedule();
      return { runId, outcome: "no_feedback", outcomeReason: "No unanalysed feedback with comments found" };
    }

    // Check for live regression set
    const liveRegressionSet = db
      .prepare("SELECT * FROM regression_sets WHERE status = 'live'")
      .get() as { id: number; inputs_json: string; version_label: string } | undefined;

    if (!liveRegressionSet) {
      db.prepare(
        "UPDATE automation_runs SET status = 'completed', outcome = 'no_regression_inputs', outcome_reason = 'No live regression set defined', feedback_count = ?, completed_at = datetime('now') WHERE id = ?"
      ).run(feedbackRows.length, runId);
      updateSchedule();
      return { runId, outcome: "no_regression_inputs", outcomeReason: "No live regression set defined" };
    }

    const regressionInputs = (JSON.parse(liveRegressionSet.inputs_json) as Array<{ input_text: string; category: string }>)
      .map((inp, i) => ({ id: i, input_text: inp.input_text }));
    const regressionSetId = liveRegressionSet.id;

    if (regressionInputs.length === 0) {
      db.prepare(
        "UPDATE automation_runs SET status = 'completed', outcome = 'no_regression_inputs', outcome_reason = 'Live regression set is empty', feedback_count = ?, completed_at = datetime('now') WHERE id = ?"
      ).run(feedbackRows.length, runId);
      updateSchedule();
      return { runId, outcome: "no_regression_inputs", outcomeReason: "Live regression set is empty" };
    }

    db.prepare("UPDATE automation_runs SET regression_set_id = ? WHERE id = ?").run(regressionSetId, runId);

    // Step 2: Analyse feedback
    const feedbackText = feedbackRows
      .map(
        (f) =>
          `[${f.type.toUpperCase()}] ${f.comment}\nOriginal: ${f.original_text.slice(0, 200)}\nRewritten: ${f.rewritten_text.slice(0, 200)}`
      )
      .join("\n\n---\n\n");

    const live = db
      .prepare("SELECT * FROM prompt_versions WHERE status = 'live'")
      .get() as { id: number; prompts_json: string; version_label: string };

    const liveChain = JSON.parse(live.prompts_json) as string[];
    const analysis = await analyseFeedback(feedbackText, liveChain);

    // Mark feedback as analysed
    const markStmt = db.prepare("UPDATE feedback SET analysed_at = datetime('now') WHERE id = ?");
    db.transaction(() => {
      for (const f of feedbackRows) markStmt.run(f.id);
    })();

    db.prepare("UPDATE automation_runs SET feedback_count = ?, recommendations_json = ? WHERE id = ?").run(
      feedbackRows.length,
      JSON.stringify(analysis.recommendations),
      runId
    );

    if (analysis.recommendations.length === 0) {
      db.prepare(
        "UPDATE automation_runs SET status = 'completed', outcome = 'no_feedback', outcome_reason = 'Analysis produced no actionable recommendations', completed_at = datetime('now') WHERE id = ?"
      ).run(runId);
      updateSchedule();
      return { runId, outcome: "no_feedback", outcomeReason: "Analysis produced no actionable recommendations" };
    }

    // Step 3: Create draft prompt chain
    updateRunStatus(runId, "creating_draft");
    const combinedImplementation = analysis.recommendations
      .map((r) => `- ${r.title}: ${r.implementationPrompt}`)
      .join("\n");

    const newChain = await applyImplementationPrompt(liveChain, combinedImplementation);

    // Archive existing draft
    db.prepare(
      "UPDATE prompt_versions SET status = 'archived', archived_at = datetime('now') WHERE status = 'draft'"
    ).run();

    // Auto-increment version label
    const maxLabel = db
      .prepare("SELECT version_label FROM prompt_versions ORDER BY id DESC LIMIT 1")
      .get() as { version_label: string } | undefined;
    const nextNum = maxLabel ? parseInt(maxLabel.version_label.replace("v", ""), 10) + 1 : 1;

    const draftResult = db
      .prepare(
        "INSERT INTO prompt_versions (version_label, status, prompts_json, source, source_description) VALUES (?, 'draft', ?, 'automation', ?)"
      )
      .run(`v${nextNum}`, JSON.stringify(newChain), `Automated improvement from ${feedbackRows.length} feedback items`);
    const draftVersionId = draftResult.lastInsertRowid as number;

    db.prepare("UPDATE automation_runs SET draft_version_id = ? WHERE id = ?").run(draftVersionId, runId);

    // Step 4: Run tests on draft
    updateRunStatus(runId, "testing");
    const draftRunId = await runTests(regressionInputs, newChain, draftVersionId, regressionSetId);
    db.prepare("UPDATE automation_runs SET draft_run_id = ? WHERE id = ?").run(draftRunId, runId);

    // Step 5: Evaluate draft
    updateRunStatus(runId, "evaluating");
    await evaluateRun(draftRunId, newChain);

    // Step 6: Ensure live baseline exists
    let liveRunId = findExistingLiveRun(live.id, regressionSetId);
    if (!liveRunId) {
      liveRunId = await runTests(regressionInputs, liveChain, live.id, regressionSetId);
      await evaluateRun(liveRunId, liveChain);
    }
    db.prepare("UPDATE automation_runs SET live_run_id = ? WHERE id = ?").run(liveRunId, runId);

    // Step 7: Compare scores
    updateRunStatus(runId, "comparing");
    const config = db.prepare("SELECT tolerance FROM automation_config WHERE id = 1").get() as { tolerance: number };
    const comparison = compareScores(draftRunId, liveRunId, config.tolerance);

    db.prepare(
      "UPDATE automation_runs SET draft_avg_score = ?, live_avg_score = ?, comparison_summary = ? WHERE id = ?"
    ).run(comparison.draftAvg, comparison.liveAvg, JSON.stringify(comparison.details), runId);

    // Step 8: Promote or skip
    if (comparison.shouldPromote) {
      updateRunStatus(runId, "promoted");

      // Promote: archive current live, set draft to live, sync prompts table
      db.transaction(() => {
        db.prepare(
          "UPDATE prompt_versions SET status = 'archived', archived_at = datetime('now') WHERE status = 'live'"
        ).run();
        db.prepare("UPDATE prompt_versions SET status = 'live' WHERE id = ?").run(draftVersionId);
        db.prepare("DELETE FROM prompts").run();
        const insert = db.prepare("INSERT INTO prompts (content, position) VALUES (?, ?)");
        newChain.forEach((content, i) => insert.run(content, i));
      })();

      // Generate improvement summary
      const summary = await generateImprovementSummary(
        analysis.recommendations,
        comparison.liveAvg,
        comparison.draftAvg,
        comparison.details
      );

      // Create update record
      const fullReport = {
        run_id: runId,
        feedback_count: feedbackRows.length,
        recommendations: analysis.recommendations,
        old_chain: liveChain,
        new_chain: newChain,
        old_version: live.version_label,
        new_version: `v${nextNum}`,
        score_comparison: comparison.details,
        old_avg: comparison.liveAvg,
        new_avg: comparison.draftAvg,
        summary,
      };

      db.prepare(
        "INSERT INTO automation_updates (automation_run_id, old_version_id, new_version_id, old_avg_score, new_avg_score, improvements_summary, full_report) VALUES (?, ?, ?, ?, ?, ?, ?)"
      ).run(runId, live.id, draftVersionId, comparison.liveAvg, comparison.draftAvg, JSON.stringify({ summary, recommendations: analysis.recommendations }), JSON.stringify(fullReport));

      db.prepare(
        "UPDATE automation_runs SET outcome = 'promoted', outcome_reason = ?, completed_at = datetime('now') WHERE id = ?"
      ).run(`Average improved from ${comparison.liveAvg.toFixed(1)} to ${comparison.draftAvg.toFixed(1)}`, runId);

      updateSchedule();
      return {
        runId,
        outcome: "promoted",
        outcomeReason: `Average improved from ${comparison.liveAvg.toFixed(1)} to ${comparison.draftAvg.toFixed(1)}`,
      };
    } else {
      db.prepare(
        "UPDATE automation_runs SET status = 'completed', outcome = 'not_promoted', outcome_reason = ?, completed_at = datetime('now') WHERE id = ?"
      ).run(comparison.reason, runId);

      updateSchedule();
      return { runId, outcome: "not_promoted", outcomeReason: comparison.reason };
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    db.prepare(
      "UPDATE automation_runs SET status = 'completed', outcome = 'failed', outcome_reason = 'Pipeline error', error_message = ?, completed_at = datetime('now') WHERE id = ?"
    ).run(message, runId);
    updateSchedule();
    return { runId, outcome: "failed", outcomeReason: "Pipeline error", error: message };
  }
}

function updateSchedule() {
  const db = getDb();
  const config = db.prepare("SELECT frequency FROM automation_config WHERE id = 1").get() as { frequency: string };
  const nextRun = calculateNextRun(config.frequency);
  db.prepare(
    "UPDATE automation_config SET last_run_at = datetime('now'), next_run_at = ?, updated_at = datetime('now') WHERE id = 1"
  ).run(nextRun);
}

async function runTests(
  inputs: Array<{ id: number; input_text: string }>,
  promptChain: string[],
  versionId: number,
  regressionSetId?: number
): Promise<number> {
  const db = getDb();
  const run = db
    .prepare("INSERT INTO test_runs (prompt_chain_snapshot, status, version_id, regression_set_id) VALUES (?, 'running', ?, ?)")
    .run(JSON.stringify(promptChain), versionId, regressionSetId ?? null);
  const runId = run.lastInsertRowid as number;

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

  db.prepare("UPDATE test_runs SET status = 'completed' WHERE id = ?").run(runId);
  return runId;
}

async function evaluateRun(runId: number, promptChain: string[]) {
  const db = getDb();
  const results = db
    .prepare("SELECT * FROM test_results WHERE run_id = ? ORDER BY id ASC")
    .all(runId) as Array<{ id: number; input_text: string; output_text: string }>;

  const pairs = results.map((r) => ({ input_text: r.input_text, output_text: r.output_text }));
  const scores = await evaluateWithJudge(pairs, promptChain);

  const updateStmt = db.prepare(
    "UPDATE test_results SET adherence_score = ?, judge_reasoning = ? WHERE id = ?"
  );
  db.transaction(() => {
    for (const score of scores) {
      const result = results[score.index];
      if (result) updateStmt.run(score.adherence_score, score.reasoning, result.id);
    }
  })();

  db.prepare("UPDATE test_runs SET status = 'evaluated' WHERE id = ?").run(runId);
}

function findExistingLiveRun(liveVersionId: number, regressionSetId: number): number | null {
  const db = getDb();
  // Find an evaluated run for the live version using the same regression set
  const run = db
    .prepare("SELECT id FROM test_runs WHERE version_id = ? AND regression_set_id = ? AND status = 'evaluated' ORDER BY id DESC LIMIT 1")
    .get(liveVersionId, regressionSetId) as { id: number } | undefined;
  return run?.id ?? null;
}

function compareScores(
  draftRunId: number,
  liveRunId: number,
  tolerance: number
): {
  shouldPromote: boolean;
  reason: string;
  draftAvg: number;
  liveAvg: number;
  details: Array<{ input_text: string; input_id: number; old_score: number; new_score: number }>;
} {
  const db = getDb();

  // Order by id to match inputs positionally (since regression set inputs use synthetic indices)
  const draftResults = db
    .prepare("SELECT input_id, input_text, adherence_score FROM test_results WHERE run_id = ? AND adherence_score IS NOT NULL ORDER BY id ASC")
    .all(draftRunId) as Array<{ input_id: number; input_text: string; adherence_score: number }>;

  const liveResults = db
    .prepare("SELECT input_id, input_text, adherence_score FROM test_results WHERE run_id = ? AND adherence_score IS NOT NULL ORDER BY id ASC")
    .all(liveRunId) as Array<{ input_id: number; input_text: string; adherence_score: number }>;

  const details: Array<{ input_text: string; input_id: number; old_score: number; new_score: number }> = [];
  const regressions: string[] = [];

  // Match by position — both runs used the same regression set so inputs are in the same order
  const count = Math.min(draftResults.length, liveResults.length);
  for (let i = 0; i < count; i++) {
    const dr = draftResults[i];
    const lr = liveResults[i];

    details.push({
      input_text: dr.input_text,
      input_id: i,
      old_score: lr.adherence_score,
      new_score: dr.adherence_score,
    });

    if (dr.adherence_score < lr.adherence_score - tolerance) {
      regressions.push(
        `Input #${i + 1}: ${lr.adherence_score} → ${dr.adherence_score} (${(dr.adherence_score - lr.adherence_score).toFixed(1)} exceeds tolerance of ${tolerance})`
      );
    }
  }

  const draftAvg = details.length > 0 ? details.reduce((s, d) => s + d.new_score, 0) / details.length : 0;
  const liveAvg = details.length > 0 ? details.reduce((s, d) => s + d.old_score, 0) / details.length : 0;

  if (regressions.length > 0) {
    return {
      shouldPromote: false,
      reason: `${regressions.length} input(s) regressed beyond tolerance: ${regressions.join("; ")}`,
      draftAvg,
      liveAvg,
      details,
    };
  }

  if (draftAvg <= liveAvg) {
    return {
      shouldPromote: false,
      reason: `Draft average (${draftAvg.toFixed(1)}) is not higher than live average (${liveAvg.toFixed(1)})`,
      draftAvg,
      liveAvg,
      details,
    };
  }

  return { shouldPromote: true, reason: "All checks passed", draftAvg, liveAvg, details };
}
