"use client";

import { useState, useEffect, useCallback, Fragment } from "react";
import Link from "next/link";
import { Zap, Play, CheckCircle, AlertTriangle, XCircle, ChevronDown, ChevronRight, Download, ArrowUp, ArrowDown, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/ui/page-header";
import { Modal } from "@/components/ui/modal";
import { EmptyState } from "@/components/ui/empty-state";
import { Spinner } from "@/components/ui/spinner";
import { ScoreRing } from "@/components/ui/score-ring";
import { useToast } from "@/components/ui/toast";

interface AutomationConfig {
  frequency: string;
  tolerance: number;
  last_run_at: string | null;
  next_run_at: string | null;
}

interface AutomationRun {
  id: number;
  status: string;
  feedback_count: number;
  draft_version_id: number | null;
  draft_avg_score: number | null;
  live_avg_score: number | null;
  comparison_summary: string;
  recommendations_json: string;
  outcome: string | null;
  outcome_reason: string | null;
  error_message: string | null;
  started_at: string;
  completed_at: string | null;
}

interface AutomationUpdate {
  id: number;
  automation_run_id: number;
  old_version_label: string;
  new_version_label: string;
  old_avg_score: number;
  new_avg_score: number;
  improvements_summary: string;
  created_at: string;
}

interface RegressionSetInfo {
  id: number;
  version_label: string;
  status: string;
  input_count: number;
  created_at: string;
}

function OutcomeBadge({ outcome }: { outcome: string | null }) {
  switch (outcome) {
    case "promoted":
      return <Badge variant="success"><CheckCircle className="w-3 h-3" /> promoted</Badge>;
    case "not_promoted":
      return <Badge variant="warning"><AlertTriangle className="w-3 h-3" /> not promoted</Badge>;
    case "failed":
      return <Badge variant="danger"><XCircle className="w-3 h-3" /> failed</Badge>;
    default:
      return <Badge variant="neutral">{outcome || "\u2014"}</Badge>;
  }
}

export default function AutomationPage() {
  const [config, setConfig] = useState<AutomationConfig | null>(null);
  const [runs, setRuns] = useState<AutomationRun[]>([]);
  const [updates, setUpdates] = useState<AutomationUpdate[]>([]);
  const [liveRegSet, setLiveRegSet] = useState<RegressionSetInfo | null>(null);
  const [draftRegSet, setDraftRegSet] = useState<RegressionSetInfo | null>(null);
  const [expandedRunId, setExpandedRunId] = useState<number | null>(null);
  const [expandedUpdateId, setExpandedUpdateId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [latestUpdate, setLatestUpdate] = useState<AutomationUpdate | null>(null);
  const { toast } = useToast();

  const loadConfig = useCallback(async () => {
    const res = await fetch("/api/automation/config");
    setConfig(await res.json());
  }, []);

  const loadRuns = useCallback(async () => {
    const res = await fetch("/api/automation/runs");
    setRuns(await res.json());
  }, []);

  const loadUpdates = useCallback(async () => {
    const res = await fetch("/api/automation/updates");
    const data: AutomationUpdate[] = await res.json();
    setUpdates(data);

    // Check for new updates since last seen
    if (data.length > 0) {
      const lastSeen = localStorage.getItem("automation_last_seen_update");
      const latest = data[0];
      if (!lastSeen || Number(lastSeen) < latest.id) {
        setLatestUpdate(latest);
        setShowModal(true);
      }
    }
  }, []);

  const loadRegressionSets = useCallback(async () => {
    const res = await fetch("/api/regression-sets");
    const sets: RegressionSetInfo[] = await res.json();
    setLiveRegSet(sets.find((s) => s.status === "live") || null);
    setDraftRegSet(sets.find((s) => s.status === "draft") || null);
  }, []);

  useEffect(() => {
    loadConfig();
    loadRuns();
    loadUpdates();
    loadRegressionSets();
  }, [loadConfig, loadRuns, loadUpdates, loadRegressionSets]);

  async function handleSaveConfig(frequency?: string, tolerance?: number) {
    setSaving(true);
    try {
      const body: Record<string, unknown> = {};
      if (frequency !== undefined) body.frequency = frequency;
      if (tolerance !== undefined) body.tolerance = tolerance;

      const res = await fetch("/api/automation/config", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (res.ok) setConfig(await res.json());
    } finally {
      setSaving(false);
    }
  }

  async function handleRunNow() {
    if (running) return;
    setRunning(true);
    try {
      const res = await fetch("/api/automation/run", { method: "POST" });
      const result = await res.json();
      await loadRuns();
      await loadUpdates();
      await loadConfig();

      if (result.outcome === "promoted") {
        // Refresh updates and show modal
        const updatesRes = await fetch("/api/automation/updates");
        const updatesData: AutomationUpdate[] = await updatesRes.json();
        if (updatesData.length > 0) {
          setLatestUpdate(updatesData[0]);
          setShowModal(true);
        }
      } else {
        toast(`Pipeline completed: ${result.outcome} \u2014 ${result.outcomeReason}`, "info");
      }
    } catch {
      toast("Pipeline failed \u2014 check console for details", "error");
    } finally {
      setRunning(false);
    }
  }

  function dismissModal() {
    if (latestUpdate) {
      localStorage.setItem("automation_last_seen_update", String(latestUpdate.id));
    }
    setShowModal(false);
  }

  function downloadReport(updateId: number) {
    window.open(`/api/automation/updates/${updateId}/report`, "_blank");
  }

  const parsedModalSummary = latestUpdate
    ? (() => {
        try {
          return JSON.parse(latestUpdate.improvements_summary) as {
            summary: string;
            recommendations: Array<{ title: string; description: string }>;
          };
        } catch {
          return null;
        }
      })()
    : null;

  return (
    <div>
      <PageHeader
        title="Automation"
        breadcrumb="Automation"
        description="Configure automated feedback analysis, prompt improvement, and deployment."
      />

      {/* Schedule Configuration */}
      <Card className="p-4 mb-6">
        <h2 className="text-sm font-semibold text-slate-600 mb-3">Schedule Configuration</h2>
        {config && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-6 items-end">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Frequency</label>
                <select
                  value={config.frequency}
                  onChange={(e) => handleSaveConfig(e.target.value)}
                  disabled={saving}
                  className="px-3 py-1.5 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-primary-500/30 focus:border-primary-300 focus:outline-none"
                >
                  <option value="disabled">Disabled</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="fortnightly">Fortnightly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Score Tolerance <span className="text-slate-400 font-normal">(max individual regression allowed)</span>
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={0}
                    max={20}
                    value={config.tolerance}
                    onChange={(e) => setConfig({ ...config, tolerance: Number(e.target.value) })}
                    onMouseUp={() => handleSaveConfig(undefined, config.tolerance)}
                    onTouchEnd={() => handleSaveConfig(undefined, config.tolerance)}
                    className="w-32"
                  />
                  <span className="text-sm font-medium w-8">{config.tolerance}</span>
                </div>
              </div>
              <Button size="md" disabled={running} onClick={handleRunNow}>
                <Play className="w-3.5 h-3.5" />
                {running ? "Running..." : "Run Now"}
              </Button>
            </div>

            <div className="flex gap-6 text-xs text-slate-500">
              {config.last_run_at && (
                <span>Last run: {new Date(config.last_run_at).toLocaleString()}</span>
              )}
              {config.next_run_at && config.frequency !== "disabled" && (
                <span>Next run: {new Date(config.next_run_at).toLocaleString()}</span>
              )}
            </div>
          </div>
        )}
      </Card>

      {running && (
        <Card className="mb-6 p-4 bg-primary-50 border-primary-200">
          <Spinner label="Running automation pipeline... This may take several minutes." />
        </Card>
      )}

      {/* Regression Test Set Status */}
      <Card className="p-4 mb-6">
        <h2 className="text-sm font-semibold text-slate-600 mb-2">Regression Test Set</h2>
        {liveRegSet ? (
          <div className="space-y-1">
            <p className="text-sm text-slate-700">
              <Badge variant="success">{liveRegSet.version_label}</Badge>
              <span className="mx-2">&middot;</span>
              <span className="font-medium text-warning-700">{liveRegSet.input_count}</span> inputs
              <span className="mx-2">&middot;</span>
              <span className="text-slate-500 text-xs">{new Date(liveRegSet.created_at).toLocaleDateString()}</span>
              <span className="mx-2">&middot;</span>
              <Link href="/admin/tests" className="text-primary-600 hover:underline text-sm">
                Manage Regression Set
              </Link>
            </p>
            {draftRegSet && (
              <p className="text-xs text-warning-700">
                Draft {draftRegSet.version_label} exists with {draftRegSet.input_count} inputs
              </p>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <span className="text-sm text-danger-600 font-medium">No live regression set defined.</span>
            <Link href="/admin/tests" className="text-sm text-primary-600 hover:underline">
              Configure in Test Suite
            </Link>
          </div>
        )}
      </Card>

      {/* Pipeline Run History */}
      <div className="mb-8">
        <h2 className="text-lg font-semibold mb-3">Pipeline Run History</h2>
        {runs.length === 0 ? (
          <Card>
            <EmptyState
              icon={Zap}
              title="No pipeline runs yet"
              description="Run the pipeline to automatically analyse feedback and improve prompts."
            />
          </Card>
        ) : (
          <Card className="overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b">
                <tr>
                  <th className="text-left p-3 font-medium w-8"></th>
                  <th className="text-left p-3 font-medium">#</th>
                  <th className="text-left p-3 font-medium">Date</th>
                  <th className="text-left p-3 font-medium">Status</th>
                  <th className="text-left p-3 font-medium">Feedback</th>
                  <th className="text-left p-3 font-medium">Outcome</th>
                  <th className="text-left p-3 font-medium">Scores</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((run) => (
                  <Fragment key={run.id}>
                    <tr
                      className="border-b cursor-pointer hover:bg-slate-50/80 transition-colors"
                      onClick={() => setExpandedRunId(expandedRunId === run.id ? null : run.id)}
                    >
                      <td className="p-3 text-slate-400">
                        {expandedRunId === run.id ? (
                          <ChevronDown className="w-4 h-4" />
                        ) : (
                          <ChevronRight className="w-4 h-4" />
                        )}
                      </td>
                      <td className="p-3 text-slate-400">{run.id}</td>
                      <td className="p-3">{new Date(run.started_at).toLocaleString()}</td>
                      <td className="p-3">
                        <Badge variant="neutral">{run.status}</Badge>
                      </td>
                      <td className="p-3">{run.feedback_count}</td>
                      <td className="p-3">
                        {run.outcome && <OutcomeBadge outcome={run.outcome} />}
                      </td>
                      <td className="p-3 text-xs">
                        {run.live_avg_score != null && run.draft_avg_score != null && (
                          <span className="flex items-center gap-1">
                            {run.live_avg_score.toFixed(1)}
                            <span className="mx-1">&rarr;</span>
                            {run.draft_avg_score.toFixed(1)}
                            {run.draft_avg_score >= run.live_avg_score ? (
                              <ArrowUp className="w-3 h-3 text-success-600" />
                            ) : (
                              <ArrowDown className="w-3 h-3 text-danger-600" />
                            )}
                          </span>
                        )}
                      </td>
                    </tr>
                    {expandedRunId === run.id && (
                      <tr className="border-b animate-fade-in">
                        <td colSpan={7} className="p-4 bg-slate-50">
                          <div className="space-y-3">
                            {run.outcome_reason && (
                              <div>
                                <p className="text-xs font-semibold text-slate-500 mb-1">Outcome Reason</p>
                                <p className="text-sm">{run.outcome_reason}</p>
                              </div>
                            )}
                            {run.error_message && (
                              <div>
                                <p className="text-xs font-semibold text-danger-500 mb-1">Error</p>
                                <p className="text-sm text-danger-700 bg-danger-50 p-2 rounded">{run.error_message}</p>
                              </div>
                            )}
                            {run.recommendations_json && run.recommendations_json !== "[]" && (
                              <div>
                                <p className="text-xs font-semibold text-slate-500 mb-1">Recommendations Applied</p>
                                <ul className="text-sm list-disc pl-5 space-y-1">
                                  {(JSON.parse(run.recommendations_json) as Array<{ title: string; description: string }>).map(
                                    (rec, i) => (
                                      <li key={i}>
                                        <span className="font-medium">{rec.title}</span>: {rec.description.slice(0, 150)}
                                        {rec.description.length > 150 ? "..." : ""}
                                      </li>
                                    )
                                  )}
                                </ul>
                              </div>
                            )}
                            {run.comparison_summary && run.comparison_summary !== "{}" && (
                              <div>
                                <p className="text-xs font-semibold text-slate-500 mb-1">Score Comparison</p>
                                <div className="max-h-40 overflow-auto bg-white border rounded p-2">
                                  <table className="w-full text-xs">
                                    <thead>
                                      <tr className="border-b">
                                        <th className="text-left p-1">Input</th>
                                        <th className="text-right p-1">Live</th>
                                        <th className="text-right p-1">Draft</th>
                                        <th className="text-right p-1">Delta</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {(JSON.parse(run.comparison_summary) as Array<{ input_text: string; old_score: number; new_score: number }>).map(
                                        (d, i) => (
                                          <tr key={i} className="border-b last:border-0 hover:bg-slate-50/80 transition-colors">
                                            <td className="p-1 truncate max-w-xs">{d.input_text.slice(0, 60)}{d.input_text.length > 60 ? "..." : ""}</td>
                                            <td className="p-1 text-right">{d.old_score}</td>
                                            <td className="p-1 text-right">{d.new_score}</td>
                                            <td className={`p-1 text-right font-medium ${d.new_score >= d.old_score ? "text-success-600" : "text-danger-600"}`}>
                                              {d.new_score >= d.old_score ? "+" : ""}{(d.new_score - d.old_score).toFixed(1)}
                                            </td>
                                          </tr>
                                        )
                                      )}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </div>

      {/* Update History */}
      <div className="mb-8">
        <h2 className="text-lg font-semibold mb-3">Update History</h2>
        {updates.length === 0 ? (
          <Card>
            <EmptyState
              icon={Sparkles}
              title="No automated updates yet"
              description="Updates appear when the pipeline successfully promotes an improved version."
            />
          </Card>
        ) : (
          <Card className="overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b">
                <tr>
                  <th className="text-left p-3 font-medium w-8"></th>
                  <th className="text-left p-3 font-medium">Date</th>
                  <th className="text-left p-3 font-medium">Version Change</th>
                  <th className="text-left p-3 font-medium">Score Change</th>
                  <th className="p-3 font-medium w-24"></th>
                </tr>
              </thead>
              <tbody>
                {updates.map((update) => (
                  <Fragment key={update.id}>
                    <tr
                      className="border-b cursor-pointer hover:bg-slate-50/80 transition-colors"
                      onClick={() => setExpandedUpdateId(expandedUpdateId === update.id ? null : update.id)}
                    >
                      <td className="p-3 text-slate-400">
                        {expandedUpdateId === update.id ? (
                          <ChevronDown className="w-4 h-4" />
                        ) : (
                          <ChevronRight className="w-4 h-4" />
                        )}
                      </td>
                      <td className="p-3">{new Date(update.created_at).toLocaleString()}</td>
                      <td className="p-3">
                        <span className="text-slate-500">{update.old_version_label}</span>
                        <ArrowUp className="w-3 h-3 text-success-600 inline mx-1.5 -rotate-45" />
                        <span className="font-medium text-success-700">{update.new_version_label}</span>
                      </td>
                      <td className="p-3">
                        <span className="text-slate-500">{update.old_avg_score.toFixed(1)}</span>
                        <ArrowUp className="w-3 h-3 text-success-600 inline mx-1.5 -rotate-45" />
                        <span className="font-medium text-success-700">{update.new_avg_score.toFixed(1)}</span>
                        <span className="ml-2 text-xs text-success-600">
                          (+{(update.new_avg_score - update.old_avg_score).toFixed(1)})
                        </span>
                      </td>
                      <td className="p-3">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            downloadReport(update.id);
                          }}
                        >
                          <Download className="w-3 h-3" />
                          Report
                        </Button>
                      </td>
                    </tr>
                    {expandedUpdateId === update.id && (
                      <tr className="border-b animate-fade-in">
                        <td colSpan={5} className="p-4 bg-slate-50">
                          {(() => {
                            try {
                              const parsed = JSON.parse(update.improvements_summary) as {
                                summary: string;
                                recommendations: Array<{ title: string; description: string }>;
                              };
                              return (
                                <div className="space-y-3">
                                  <div>
                                    <p className="text-xs font-semibold text-slate-500 mb-1">Improvement Summary</p>
                                    <p className="text-sm whitespace-pre-wrap">{parsed.summary}</p>
                                  </div>
                                  {parsed.recommendations && (
                                    <div>
                                      <p className="text-xs font-semibold text-slate-500 mb-1">Recommendations Applied</p>
                                      <ul className="text-sm list-disc pl-5 space-y-1">
                                        {parsed.recommendations.map((r, i) => (
                                          <li key={i}><span className="font-medium">{r.title}</span></li>
                                        ))}
                                      </ul>
                                    </div>
                                  )}
                                </div>
                              );
                            } catch {
                              return <p className="text-sm text-slate-500">Summary unavailable</p>;
                            }
                          })()}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </div>

      {/* Improvement Modal */}
      <Modal open={showModal && !!latestUpdate && !!parsedModalSummary} onClose={dismissModal} maxWidth="max-w-lg">
        <div className="p-6">
          {/* Success icon with sparkle animation */}
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 bg-success-100 rounded-full flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-success-600 animate-confetti" />
            </div>
            <h2 className="text-xl font-bold">Rewriter Improved!</h2>
          </div>

          {latestUpdate && parsedModalSummary && (
            <>
              <div className="mb-4 p-3 bg-success-50 border border-success-200 rounded-lg">
                <div className="flex justify-between text-sm">
                  <span className="text-slate-600">Average Score</span>
                  <span>
                    <span className="text-slate-500">{latestUpdate.old_avg_score.toFixed(1)}</span>
                    <ArrowUp className="w-3 h-3 text-success-600 inline mx-1.5 -rotate-45" />
                    <span className="font-bold text-success-700">{latestUpdate.new_avg_score.toFixed(1)}</span>
                    <span className="ml-2 text-success-600 font-medium">
                      (+{(latestUpdate.new_avg_score - latestUpdate.old_avg_score).toFixed(1)})
                    </span>
                  </span>
                </div>
                <div className="flex justify-between text-sm mt-1">
                  <span className="text-slate-600">Version</span>
                  <span>
                    {latestUpdate.old_version_label}
                    <ArrowUp className="w-3 h-3 text-success-600 inline mx-1.5 -rotate-45" />
                    <span className="font-medium">{latestUpdate.new_version_label}</span>
                  </span>
                </div>
              </div>

              <div className="mb-4">
                <p className="text-xs font-semibold text-slate-500 mb-2">What Changed</p>
                <p className="text-sm text-slate-700 whitespace-pre-wrap">{parsedModalSummary.summary}</p>
              </div>

              {parsedModalSummary.recommendations && parsedModalSummary.recommendations.length > 0 && (
                <div className="mb-4">
                  <p className="text-xs font-semibold text-slate-500 mb-2">Improvements Applied</p>
                  <ul className="space-y-1">
                    {parsedModalSummary.recommendations.map((r, i) => (
                      <li key={i} className="text-sm text-slate-700 flex items-start gap-2">
                        <span className="text-success-500 mt-0.5">&#x2022;</span>
                        <span><span className="font-medium">{r.title}</span>: {r.description.slice(0, 100)}{r.description.length > 100 ? "..." : ""}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex gap-3 mt-6">
                <Button
                  variant="secondary"
                  size="md"
                  onClick={() => downloadReport(latestUpdate.id)}
                >
                  <Download className="w-3.5 h-3.5" />
                  Download Report
                </Button>
                <Button size="md" className="flex-1" onClick={dismissModal}>
                  Got it
                </Button>
              </div>
            </>
          )}
        </div>
      </Modal>
    </div>
  );
}
