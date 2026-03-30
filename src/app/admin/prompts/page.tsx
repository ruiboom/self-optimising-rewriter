"use client";

import { useState, useEffect, useCallback } from "react";
import { ChevronDown, ChevronRight, Plus, Save, Play, ArrowUpCircle, Trash2, ArrowUp, ArrowDown, FilePlus, Archive, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs } from "@/components/ui/tabs";
import { EmptyState } from "@/components/ui/empty-state";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Spinner } from "@/components/ui/spinner";
import { ScoreRing } from "@/components/ui/score-ring";
import { useToast } from "@/components/ui/toast";

interface PromptVersion {
  id: number;
  version_label: string;
  status: string;
  prompts_json: string[];
  source: string;
  source_description: string;
  created_at: string;
  archived_at: string | null;
  testRuns: Array<{
    id: number;
    status: string;
    avg_score: number | null;
    result_count: number;
  }>;
}

type TabKey = "live" | "draft" | "archive";

export default function PromptsPage() {
  const { toast } = useToast();

  const [activeTab, setActiveTab] = useState<TabKey>(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const tab = params.get("tab");
      if (tab === "live" || tab === "draft" || tab === "archive") return tab;
    }
    return "live";
  });

  const [liveVersion, setLiveVersion] = useState<PromptVersion | null>(null);
  const [draftVersion, setDraftVersion] = useState<PromptVersion | null>(null);
  const [archivedVersions, setArchivedVersions] = useState<PromptVersion[]>([]);
  const [expandedArchiveId, setExpandedArchiveId] = useState<number | null>(null);

  // Draft editing state
  const [draftChain, setDraftChain] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [creating, setCreating] = useState(false);
  const [promoting, setPromoting] = useState(false);
  const [runningTests, setRunningTests] = useState(false);
  const [evaluatingTests, setEvaluatingTests] = useState(false);

  // Confirm dialog state
  const [confirmPromote, setConfirmPromote] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const loadVersions = useCallback(async () => {
    const res = await fetch("/api/prompt-versions");
    const data: PromptVersion[] = await res.json();

    setLiveVersion(data.find((v) => v.status === "live") || null);
    const draft = data.find((v) => v.status === "draft") || null;
    setDraftVersion(draft);
    if (draft) setDraftChain(draft.prompts_json);
    setArchivedVersions(data.filter((v) => v.status === "archived"));
  }, []);

  useEffect(() => {
    loadVersions();
  }, [loadVersions]);

  function switchTab(tab: TabKey) {
    setActiveTab(tab);
    window.history.replaceState(null, "", `/admin/prompts?tab=${tab}`);
  }

  async function createDraftFromVersion(versionId: number) {
    setCreating(true);
    try {
      const res = await fetch("/api/prompt-versions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fromVersionId: versionId }),
      });
      if (res.ok) {
        await loadVersions();
        switchTab("draft");
      } else {
        const data = await res.json();
        toast(data.error || "Failed to create draft", "error");
      }
    } catch {
      toast("Network error", "error");
    } finally {
      setCreating(false);
    }
  }

  async function saveDraft() {
    if (!draftVersion) return;
    setSaving(true);
    try {
      await fetch("/api/prompt-versions", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: draftVersion.id, prompts_json: draftChain }),
      });
      setSaved(true);
      await loadVersions();
    } catch {
      toast("Failed to save", "error");
    } finally {
      setSaving(false);
    }
  }

  async function doPromoteDraft() {
    if (!draftVersion) return;
    setPromoting(true);
    try {
      const res = await fetch("/api/prompt-versions/promote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ versionId: draftVersion.id }),
      });
      if (res.ok) {
        await loadVersions();
        switchTab("live");
      } else {
        const data = await res.json();
        toast(data.error || "Failed to promote", "error");
      }
    } catch {
      toast("Network error", "error");
    } finally {
      setPromoting(false);
    }
  }

  async function doDiscardDraft() {
    if (!draftVersion) return;
    try {
      await fetch("/api/prompt-versions", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: draftVersion.id }),
      });
      await loadVersions();
    } catch {
      toast("Network error", "error");
    }
  }

  async function runTestsOnDraft() {
    if (!draftVersion) return;
    // Save draft first
    await saveDraft();
    setRunningTests(true);
    try {
      const res = await fetch("/api/test-suite/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ versionId: draftVersion.id }),
      });
      if (res.ok) {
        const data = await res.json();
        // Auto-evaluate with Opus
        setRunningTests(false);
        setEvaluatingTests(true);
        await fetch("/api/test-suite/evaluate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ runId: data.runId }),
        });
        await loadVersions();
      } else {
        const data = await res.json();
        toast(data.error || "Failed to run tests", "error");
      }
    } catch {
      toast("Network error", "error");
    } finally {
      setRunningTests(false);
      setEvaluatingTests(false);
    }
  }

  function updateDraftStep(index: number, content: string) {
    setDraftChain((prev) => prev.map((p, i) => (i === index ? content : p)));
    setSaved(false);
  }

  function addDraftStep() {
    setDraftChain((prev) => [...prev, ""]);
    setSaved(false);
  }

  function removeDraftStep(index: number) {
    setDraftChain((prev) => prev.filter((_, i) => i !== index));
    setSaved(false);
  }

  function moveDraftStep(index: number, direction: -1 | 1) {
    const newIndex = index + direction;
    if (newIndex < 0 || newIndex >= draftChain.length) return;
    const newChain = [...draftChain];
    [newChain[index], newChain[newIndex]] = [newChain[newIndex], newChain[index]];
    setDraftChain(newChain);
    setSaved(false);
  }

  const tabItems = [
    { key: "live", label: "Live", badge: liveVersion ? <Badge variant="live">{liveVersion.version_label}</Badge> : undefined },
    { key: "draft", label: "Draft", badge: draftVersion ? <Badge variant="draft">{draftVersion.version_label}</Badge> : undefined },
    { key: "archive", label: "Archive" },
  ];

  return (
    <div>
      <PageHeader
        title="Prompt Chain"
        breadcrumb="Prompts"
        description="Manage the prompt chain used for all rewrites. Edit drafts, test, and promote."
      />

      <Tabs tabs={tabItems} activeTab={activeTab} onTabChange={(key) => switchTab(key as TabKey)} />

      {/* Live Tab */}
      {activeTab === "live" && (
        <div className="animate-fade-in">
          {liveVersion ? (
            <>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <Badge variant="live">{liveVersion.version_label} — Live</Badge>
                  <span className="text-xs text-slate-400">
                    {liveVersion.source === "feedback-implementation" ? "From feedback" : "Manual"} · {new Date(liveVersion.created_at).toLocaleDateString()}
                  </span>
                </div>
                <Button size="md" onClick={() => createDraftFromVersion(liveVersion.id)} disabled={creating}>
                  {creating ? "Creating..." : "Create Draft from Live"}
                </Button>
              </div>

              <p className="text-sm text-slate-500 mb-4">
                This is the active prompt chain used for all rewrites. Create a draft to make changes.
              </p>

              <div className="space-y-0">
                {liveVersion.prompts_json.map((prompt, index) => (
                  <div key={index} className="relative pl-8">
                    {/* Connector line */}
                    {index < liveVersion.prompts_json.length - 1 && (
                      <div className="absolute left-3 top-10 bottom-0 w-px bg-slate-200" />
                    )}
                    {/* Step dot */}
                    <div className="absolute left-0 top-3 w-6 h-6 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center text-xs font-semibold">
                      {index + 1}
                    </div>
                    <Card className="p-4 mb-3">
                      <p className="text-sm whitespace-pre-wrap text-slate-700">{prompt}</p>
                    </Card>
                  </div>
                ))}
              </div>

              {liveVersion.testRuns.length > 0 && (
                <div className="mt-6">
                  <h3 className="text-sm font-semibold text-slate-500 mb-2">Test History</h3>
                  <div className="flex gap-2 flex-wrap">
                    {liveVersion.testRuns.map((run) => (
                      <span key={run.id} className="text-xs bg-slate-100 px-2 py-1 rounded inline-flex items-center gap-1.5">
                        Run #{run.id} ({run.status})
                        {run.avg_score !== null && (
                          <>
                            <ScoreRing score={run.avg_score} size={18} strokeWidth={2} />
                            <span>Avg: {run.avg_score.toFixed(1)}</span>
                          </>
                        )}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <EmptyState
              icon={Wand2}
              title="No live version"
              description="No live prompt version found. Create your first prompt chain to get started."
            />
          )}
        </div>
      )}

      {/* Draft Tab */}
      {activeTab === "draft" && (
        <div className="animate-fade-in">
          {draftVersion ? (
            <>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <Badge variant="draft">{draftVersion.version_label} — Draft</Badge>
                  <span className="text-xs text-slate-400">
                    {draftVersion.source === "feedback-implementation"
                      ? `From feedback: ${draftVersion.source_description}`
                      : draftVersion.source_description} · {new Date(draftVersion.created_at).toLocaleDateString()}
                  </span>
                </div>
                <div className="flex gap-2">
                  <Button variant="secondary" size="sm" onClick={addDraftStep}>
                    <Plus className="w-3.5 h-3.5" />Add Step
                  </Button>
                  <Button size="sm" onClick={saveDraft} disabled={saving}>
                    <Save className="w-3.5 h-3.5" />{saving ? "Saving..." : saved ? "Saved!" : "Save Draft"}
                  </Button>
                </div>
              </div>

              <p className="text-sm text-slate-500 mb-4">
                Edit the draft prompt chain below. Save, test, then promote to live when ready.
              </p>

              <div className="space-y-0">
                {draftChain.map((prompt, index) => (
                  <div key={index} className="relative pl-8">
                    {/* Connector line */}
                    {index < draftChain.length - 1 && (
                      <div className="absolute left-3 top-10 bottom-0 w-px bg-slate-200" />
                    )}
                    {/* Step dot */}
                    <div className="absolute left-0 top-3 w-6 h-6 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center text-xs font-semibold">
                      {index + 1}
                    </div>
                    <Card className="p-4 mb-3">
                      <div className="flex items-center justify-end mb-2 gap-1">
                        <Button variant="ghost" size="sm" onClick={() => moveDraftStep(index, -1)} disabled={index === 0}>
                          <ArrowUp className="w-3 h-3" />
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => moveDraftStep(index, 1)} disabled={index === draftChain.length - 1}>
                          <ArrowDown className="w-3 h-3" />
                        </Button>
                        <Button variant="danger" size="sm" onClick={() => removeDraftStep(index)}>
                          <Trash2 className="w-3 h-3" />
                        </Button>
                      </div>
                      <textarea
                        value={prompt}
                        onChange={(e) => updateDraftStep(index, e.target.value)}
                        rows={4}
                        className="w-full p-3 border border-slate-200 rounded-lg focus:ring-2 focus:ring-primary-500/30 focus:border-primary-300 focus:outline-none text-sm"
                        placeholder="Enter the prompt for this step..."
                      />
                    </Card>
                  </div>
                ))}
              </div>

              {draftChain.length === 0 && (
                <EmptyState
                  icon={Plus}
                  title="No steps yet"
                  description='No steps in this draft. Click "Add Step" to create one.'
                />
              )}

              {/* Draft actions */}
              <div className="mt-6 flex gap-3 border-t border-slate-200 pt-6">
                <Button size="md" onClick={runTestsOnDraft} disabled={runningTests || evaluatingTests || draftChain.length === 0}>
                  <Play className="w-3.5 h-3.5" />{runningTests ? "Running..." : evaluatingTests ? "Evaluating..." : "Run Tests"}
                </Button>
                <Button variant="success" size="md" onClick={() => setConfirmPromote(true)} disabled={promoting || draftChain.length === 0}>
                  <ArrowUpCircle className="w-3.5 h-3.5" />{promoting ? "Promoting..." : "Promote to Live"}
                </Button>
                <Button variant="danger" size="md" onClick={() => setConfirmDiscard(true)}>
                  <Trash2 className="w-3.5 h-3.5" />Discard
                </Button>
              </div>

              {(runningTests || evaluatingTests) && (
                <Card className="mt-4 p-4">
                  <Spinner label={runningTests
                    ? "Running all test inputs through the draft chain... This may take several minutes."
                    : "Evaluating outputs with Opus LLM-as-judge... This may take several minutes."
                  } />
                </Card>
              )}

              {draftVersion.testRuns.length > 0 && (
                <div className="mt-6">
                  <h3 className="text-sm font-semibold text-slate-500 mb-2">Test Results for this Draft</h3>
                  <div className="flex gap-2 flex-wrap">
                    {draftVersion.testRuns.map((run) => (
                      <span key={run.id} className="text-xs bg-slate-100 px-2 py-1 rounded inline-flex items-center gap-1.5">
                        Run #{run.id} ({run.status})
                        {run.avg_score !== null && (
                          <>
                            <ScoreRing score={run.avg_score} size={18} strokeWidth={2} />
                            <span className={`font-semibold ${run.avg_score >= 70 ? "text-success-600" : run.avg_score >= 40 ? "text-warning-600" : "text-danger-600"}`}>
                              Avg: {run.avg_score.toFixed(1)}
                            </span>
                          </>
                        )}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="text-center py-12 text-slate-500">
              <p className="mb-3">No draft exists.</p>
              <p className="text-sm">
                Create one from the{" "}
                <button onClick={() => switchTab("live")} className="text-primary-600 hover:underline">
                  Live tab
                </button>
                , or implement a recommendation from the{" "}
                <a href="/admin/feedback" className="text-primary-600 hover:underline">
                  Feedback page
                </a>
                .
              </p>
            </div>
          )}
        </div>
      )}

      {/* Archive Tab */}
      {activeTab === "archive" && (
        <div className="animate-fade-in">
          {archivedVersions.length === 0 ? (
            <EmptyState
              icon={Archive}
              title="No archived versions"
              description="Archived prompt versions will appear here after being replaced by newer versions."
            />
          ) : (
            <div className="space-y-3">
              {archivedVersions.map((version) => (
                <Card key={version.id} className="overflow-hidden">
                  <button
                    onClick={() =>
                      setExpandedArchiveId(expandedArchiveId === version.id ? null : version.id)
                    }
                    className="w-full text-left p-4 flex justify-between items-center hover:bg-slate-50"
                  >
                    <div className="flex items-center gap-3">
                      {expandedArchiveId === version.id ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
                      <span className="text-sm font-semibold">{version.version_label}</span>
                      <Badge variant="neutral">
                        {version.source === "feedback-implementation" ? "Feedback" : "Manual"}
                      </Badge>
                      <span className="text-xs text-slate-400">
                        Created {new Date(version.created_at).toLocaleDateString()}
                        {version.archived_at && ` · Archived ${new Date(version.archived_at).toLocaleDateString()}`}
                      </span>
                      {version.testRuns.some((r) => r.avg_score !== null) && (
                        <span className="text-xs font-medium inline-flex items-center gap-1.5">
                          Avg Score:{" "}
                          <ScoreRing score={version.testRuns.find((r) => r.avg_score !== null)?.avg_score || 0} size={18} strokeWidth={2} />
                          <span
                            className={
                              (version.testRuns.find((r) => r.avg_score !== null)?.avg_score || 0) >= 70
                                ? "text-success-600"
                                : "text-warning-600"
                            }
                          >
                            {version.testRuns
                              .find((r) => r.avg_score !== null)
                              ?.avg_score?.toFixed(1)}
                          </span>
                        </span>
                      )}
                    </div>
                  </button>
                  {expandedArchiveId === version.id && (
                    <div className="px-4 pb-4 border-t border-slate-200 bg-slate-50">
                      {version.source_description && (
                        <p className="text-xs text-slate-500 mt-3 mb-2">{version.source_description}</p>
                      )}
                      <div className="space-y-0 mt-3">
                        {version.prompts_json.map((prompt, i) => (
                          <div key={i} className="relative pl-8">
                            {i < version.prompts_json.length - 1 && (
                              <div className="absolute left-3 top-10 bottom-0 w-px bg-slate-200" />
                            )}
                            <div className="absolute left-0 top-3 w-6 h-6 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center text-xs font-semibold">
                              {i + 1}
                            </div>
                            <Card className="p-3 mb-3">
                              <p className="text-sm whitespace-pre-wrap">{prompt}</p>
                            </Card>
                          </div>
                        ))}
                      </div>
                      <Button size="sm" onClick={() => createDraftFromVersion(version.id)} disabled={creating}>
                        <FilePlus className="w-3.5 h-3.5" />{creating ? "Creating..." : "Restore as Draft"}
                      </Button>
                    </div>
                  )}
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Confirm Dialogs */}
      <ConfirmDialog
        open={confirmPromote}
        onClose={() => setConfirmPromote(false)}
        onConfirm={doPromoteDraft}
        title="Promote draft to live?"
        description="The current live version will be archived and this draft will become the active prompt chain for all rewrites."
        confirmLabel="Promote to Live"
        danger={false}
      />
      <ConfirmDialog
        open={confirmDiscard}
        onClose={() => setConfirmDiscard(false)}
        onConfirm={doDiscardDraft}
        title="Discard this draft?"
        description="This draft will be archived. You can restore it later from the Archive tab."
        confirmLabel="Discard Draft"
        danger={true}
      />
    </div>
  );
}
