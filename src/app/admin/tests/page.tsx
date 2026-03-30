"use client";

import { useState, useEffect, useCallback, Fragment } from "react";
import { FlaskConical, Plus, Play, Brain, Trash2, ChevronDown, ChevronRight, ArrowUpCircle, Download } from "lucide-react";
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

interface TestInput {
  id: number;
  input_text: string;
  category: string;
  is_default: number;
  is_regression: number;
}

interface TestResult {
  id: number;
  input_text: string;
  output_text: string;
  adherence_score: number | null;
  judge_reasoning: string | null;
}

interface TestRun {
  id: number;
  status: string;
  created_at: string;
  version_id: number | null;
  version_label?: string;
}

interface RegressionSetInput {
  input_text: string;
  category: string;
}

interface RegressionSet {
  id: number;
  version_label: string;
  status: string;
  inputs_json: string;
  inputs: RegressionSetInput[];
  input_count: number;
  source: string;
  source_description: string;
  created_at: string;
  archived_at: string | null;
}

interface PromptVersion {
  id: number;
  version_label: string;
  status: string;
}

type RegTab = "live" | "draft" | "archive";

export default function TestsPage() {
  const { toast } = useToast();

  const [inputs, setInputs] = useState<TestInput[]>([]);
  const [runs, setRuns] = useState<TestRun[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<number | null>(null);
  const [results, setResults] = useState<TestResult[]>([]);
  const [expandedRow, setExpandedRow] = useState<number | null>(null);
  const [selectedInputIds, setSelectedInputIds] = useState<Set<number>>(new Set());

  const [generating, setGenerating] = useState(false);
  const [running, setRunning] = useState(false);
  const [evaluating, setEvaluating] = useState(false);

  // Prompt version selector
  const [promptVersions, setPromptVersions] = useState<PromptVersion[]>([]);
  const [selectedVersionId, setSelectedVersionId] = useState<number | null>(null);

  const [newInput, setNewInput] = useState("");
  const [generateCount, setGenerateCount] = useState(100);
  const [persona, setPersona] = useState("");

  // Regression set state
  const [regSets, setRegSets] = useState<RegressionSet[]>([]);
  const [regTab, setRegTab] = useState<RegTab>("live");
  const [regNewInput, setRegNewInput] = useState("");
  const [regNewCategory, setRegNewCategory] = useState("general");
  const [editingRegIdx, setEditingRegIdx] = useState<number | null>(null);
  const [editingRegText, setEditingRegText] = useState("");
  const [expandedArchiveId, setExpandedArchiveId] = useState<number | null>(null);
  const [regSaving, setRegSaving] = useState(false);
  const [regPromoting, setRegPromoting] = useState(false);

  // Confirm dialog state
  const [confirmPromote, setConfirmPromote] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const loadInputs = useCallback(async () => {
    const res = await fetch("/api/test-suite/inputs");
    setInputs(await res.json());
  }, []);

  const loadRuns = useCallback(async () => {
    const res = await fetch("/api/test-suite/results");
    const data = await res.json();
    setRuns(data.runs || []);
  }, []);

  const loadResults = useCallback(async (runId: number) => {
    const res = await fetch(`/api/test-suite/results?runId=${runId}`);
    const data = await res.json();
    setResults(data.results || []);
    setSelectedRunId(runId);
  }, []);

  const loadPromptVersions = useCallback(async () => {
    const res = await fetch("/api/prompt-versions");
    const data: PromptVersion[] = await res.json();
    const active = data.filter((v) => v.status === "live" || v.status === "draft");
    setPromptVersions(active);
    // Default to live version
    const live = active.find((v) => v.status === "live");
    if (live && !selectedVersionId) {
      setSelectedVersionId(live.id);
    }
  }, [selectedVersionId]);

  const loadRegSets = useCallback(async () => {
    const res = await fetch("/api/regression-sets");
    const data: RegressionSet[] = await res.json();
    setRegSets(data);
    // Auto-switch to draft tab if one exists
    if (data.some((s) => s.status === "draft")) {
      setRegTab("draft");
    } else if (data.some((s) => s.status === "live")) {
      setRegTab("live");
    }
  }, []);

  useEffect(() => {
    loadInputs();
    loadRuns();
    loadRegSets();
    loadPromptVersions();
  }, [loadInputs, loadRuns, loadRegSets, loadPromptVersions]);

  const liveSet = regSets.find((s) => s.status === "live") || null;
  const draftSet = regSets.find((s) => s.status === "draft") || null;
  const archivedSets = regSets.filter((s) => s.status === "archived");
  const viewingSet = regTab === "live" ? liveSet : regTab === "draft" ? draftSet : null;

  async function handleGenerate() {
    setGenerating(true);
    try {
      const res = await fetch("/api/test-suite/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ count: generateCount, persona }),
      });
      const data = await res.json();
      if (res.ok) {
        toast(`Generated ${data.count} test inputs`, "success");
        await loadInputs();
      } else {
        toast(data.error || "Failed to generate", "error");
      }
    } catch {
      toast("Network error", "error");
    } finally {
      setGenerating(false);
    }
  }

  async function handleRun() {
    setRunning(true);
    try {
      const runBody: Record<string, number> = {};
      if (selectedVersionId) {
        runBody.versionId = selectedVersionId;
      }
      const res = await fetch("/api/test-suite/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(runBody),
      });
      const data = await res.json();
      if (res.ok) {
        // Auto-evaluate with Opus
        setRunning(false);
        setEvaluating(true);
        await fetch("/api/test-suite/evaluate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ runId: data.runId }),
        });
        await loadRuns();
        await loadResults(data.runId);
      } else {
        toast(data.error || "Failed to run tests", "error");
      }
    } catch {
      toast("Network error", "error");
    } finally {
      setRunning(false);
      setEvaluating(false);
    }
  }

  async function handleEvaluate() {
    if (!selectedRunId) return;
    setEvaluating(true);
    try {
      const res = await fetch("/api/test-suite/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ runId: selectedRunId }),
      });
      if (res.ok) {
        await loadResults(selectedRunId);
      } else {
        const data = await res.json();
        toast(data.error || "Failed to evaluate", "error");
      }
    } catch {
      toast("Network error", "error");
    } finally {
      setEvaluating(false);
    }
  }

  async function handleAddInput() {
    if (!newInput.trim()) return;
    await fetch("/api/test-suite/inputs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input_text: newInput }),
    });
    setNewInput("");
    await loadInputs();
  }

  async function handleDeleteInput(id: number) {
    await fetch("/api/test-suite/inputs", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    setSelectedInputIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    await loadInputs();
  }

  function toggleInputSelection(id: number) {
    setSelectedInputIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  function selectAllInputs() {
    setSelectedInputIds(new Set(inputs.map((i) => i.id)));
  }

  function deselectAllInputs() {
    setSelectedInputIds(new Set());
  }

  // Regression set actions
  async function handleCreateDraft(fromSetId?: number) {
    setRegSaving(true);
    try {
      const body = fromSetId ? { fromSetId } : {};
      await fetch("/api/regression-sets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      await loadRegSets();
      setRegTab("draft");
    } finally {
      setRegSaving(false);
    }
  }

  async function handleImportFromTestInputs() {
    setRegSaving(true);
    try {
      const res = await fetch("/api/regression-sets/import", { method: "POST" });
      if (res.ok) {
        await loadRegSets();
        setRegTab("draft");
      } else {
        const data = await res.json();
        toast(data.error || "Failed to import", "error");
      }
    } finally {
      setRegSaving(false);
    }
  }

  async function handleAddSelectedToRegSet() {
    const selected = inputs.filter((i) => selectedInputIds.has(i.id));
    if (selected.length === 0) return;

    setRegSaving(true);
    try {
      // Ensure a draft exists
      let draft = draftSet;
      if (!draft) {
        const createRes = await fetch("/api/regression-sets", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(liveSet ? { fromSetId: liveSet.id } : {}),
        });
        draft = await createRes.json();
      }
      if (!draft) return;

      // Append selected inputs
      const currentInputs = draft.inputs || [];
      const newInputs = [
        ...currentInputs,
        ...selected.map((i) => ({ input_text: i.input_text, category: i.category })),
      ];

      await fetch("/api/regression-sets", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: draft.id, inputs_json: newInputs }),
      });

      setSelectedInputIds(new Set());
      await loadRegSets();
      setRegTab("draft");
    } finally {
      setRegSaving(false);
    }
  }

  async function handleUpdateDraftInputs(newInputs: RegressionSetInput[]) {
    if (!draftSet) return;
    setRegSaving(true);
    try {
      await fetch("/api/regression-sets", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: draftSet.id, inputs_json: newInputs }),
      });
      await loadRegSets();
    } finally {
      setRegSaving(false);
    }
  }

  async function handlePromoteRegSet() {
    if (!draftSet) return;
    setRegPromoting(true);
    try {
      await fetch("/api/regression-sets/promote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ setId: draftSet.id }),
      });
      await loadRegSets();
      setRegTab("live");
    } finally {
      setRegPromoting(false);
    }
  }

  async function handleDiscardDraft() {
    if (!draftSet) return;
    await fetch("/api/regression-sets", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: draftSet.id }),
    });
    await loadRegSets();
    setRegTab("live");
  }

  function handleRemoveRegInput(idx: number) {
    if (!draftSet) return;
    const updated = draftSet.inputs.filter((_, i) => i !== idx);
    handleUpdateDraftInputs(updated);
  }

  function handleAddRegInput() {
    if (!draftSet || !regNewInput.trim()) return;
    const updated = [...draftSet.inputs, { input_text: regNewInput.trim(), category: regNewCategory }];
    setRegNewInput("");
    handleUpdateDraftInputs(updated);
  }

  function handleSaveRegEdit(idx: number) {
    if (!draftSet || !editingRegText.trim()) return;
    const updated = [...draftSet.inputs];
    updated[idx] = { ...updated[idx], input_text: editingRegText.trim() };
    setEditingRegIdx(null);
    handleUpdateDraftInputs(updated);
  }

  const scoredResults = results.filter((r) => r.adherence_score !== null);
  const avgScore =
    scoredResults.length > 0
      ? (
          scoredResults.reduce((s, r) => s + (r.adherence_score || 0), 0) /
          scoredResults.length
        ).toFixed(1)
      : null;
  const passCount = scoredResults.filter(
    (r) => (r.adherence_score || 0) >= 70
  ).length;

  const regTabs = [
    {
      key: "live",
      label: `Live ${liveSet ? `(${liveSet.version_label})` : ""}`,
    },
    {
      key: "draft",
      label: `Draft ${draftSet ? `(${draftSet.version_label})` : ""}`,
    },
    {
      key: "archive",
      label: `Archive (${archivedSets.length})`,
    },
  ];

  return (
    <div>
      <PageHeader
        title="Test Suite"
        breadcrumb="Test Suite"
        description="Generate test inputs, run through the prompt chain, and evaluate with LLM-as-judge."
      />

      {/* Confirm Dialogs */}
      <ConfirmDialog
        open={confirmPromote}
        onClose={() => setConfirmPromote(false)}
        onConfirm={handlePromoteRegSet}
        title="Promote Regression Set"
        description="Promote this draft regression set to live? The current live set will be archived."
        confirmLabel="Promote to Live"
        danger={false}
      />
      <ConfirmDialog
        open={confirmDiscard}
        onClose={() => setConfirmDiscard(false)}
        onConfirm={handleDiscardDraft}
        title="Discard Draft"
        description="Discard this draft regression set? This action cannot be undone."
        confirmLabel="Discard Draft"
        danger={true}
      />

      {/* Generate Controls */}
      <Card className="p-4 mb-6">
        <h2 className="text-sm font-semibold text-slate-600 mb-3">Generate Test Inputs</h2>
        <div className="flex gap-4 items-end mb-3">
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Count</label>
            <input
              type="number"
              value={generateCount}
              onChange={(e) => setGenerateCount(Math.max(1, Math.min(500, parseInt(e.target.value) || 1)))}
              min={1}
              max={500}
              className="w-24 px-3 py-1.5 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-primary-500/30 focus:border-primary-300 focus:outline-none"
            />
          </div>
          <Button
            variant="secondary"
            size="md"
            onClick={handleGenerate}
            disabled={generating}
          >
            {generating ? "Generating..." : `Generate ${generateCount} Inputs`}
          </Button>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-500 mb-1">
            Persona / Context <span className="text-slate-400 font-normal">(optional — guides the style and content of generated inputs)</span>
          </label>
          <textarea
            value={persona}
            onChange={(e) => setPersona(e.target.value)}
            rows={2}
            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-primary-500/30 focus:border-primary-300 focus:outline-none"
            placeholder='e.g. "Users are non-native English speakers writing business emails to clients in the financial sector"'
          />
        </div>
      </Card>

      {/* Run & Evaluate Controls */}
      <div className="flex items-center gap-3 mb-6">
        <select
          value={selectedVersionId ?? ""}
          onChange={(e) => setSelectedVersionId(e.target.value ? Number(e.target.value) : null)}
          className="px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-primary-500/30 focus:border-primary-300 focus:outline-none"
        >
          {promptVersions.map((v) => (
            <option key={v.id} value={v.id}>
              {v.version_label} ({v.status})
            </option>
          ))}
        </select>
        <Button
          size="md"
          onClick={handleRun}
          disabled={running || evaluating || inputs.length === 0}
        >
          <Play className="w-3.5 h-3.5" />
          {running ? "Running..." : evaluating ? "Evaluating..." : "Run Tests"}
        </Button>
        <Button
          size="md"
          onClick={handleEvaluate}
          disabled={evaluating || running || !selectedRunId}
        >
          <Brain className="w-3.5 h-3.5" />
          {evaluating ? "Evaluating..." : "Re-evaluate (Opus)"}
        </Button>
      </div>

      {(running || evaluating || generating) && (
        <Card className="mb-6 p-4 border-primary-200 bg-primary-50">
          <Spinner
            label={
              generating
                ? "Generating test inputs with Sonnet..."
                : running
                  ? "Running all test inputs through the rewrite chain (Sonnet)... This may take several minutes."
                  : "Evaluating with Opus LLM-as-judge... This may take several minutes."
            }
          />
        </Card>
      )}

      {/* Test Inputs */}
      <div className="mb-8">
        <h2 className="text-lg font-semibold mb-3">
          Test Inputs ({inputs.length})
        </h2>
        <div className="flex gap-2 mb-3">
          <input
            value={newInput}
            onChange={(e) => setNewInput(e.target.value)}
            placeholder="Add a test input..."
            className="flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-primary-500/30 focus:border-primary-300 focus:outline-none"
            onKeyDown={(e) => e.key === "Enter" && handleAddInput()}
          />
          <Button variant="secondary" size="md" onClick={handleAddInput}>
            Add
          </Button>
        </div>
        {inputs.length > 0 ? (
          <>
            <div className="flex gap-2 mb-2">
              <Button variant="ghost" size="sm" onClick={selectAllInputs}>
                Select All
              </Button>
              <Button variant="ghost" size="sm" onClick={deselectAllInputs}>
                Deselect All
              </Button>
              {selectedInputIds.size > 0 && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleAddSelectedToRegSet}
                  disabled={regSaving}
                >
                  Add {selectedInputIds.size} Selected to Regression Set
                </Button>
              )}
            </div>
            <Card className="max-h-60 overflow-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b sticky top-0">
                  <tr>
                    <th className="p-2 w-10 text-center font-medium"></th>
                    <th className="text-left p-2 font-medium w-8">#</th>
                    <th className="text-left p-2 font-medium">Input</th>
                    <th className="text-left p-2 font-medium w-24">Category</th>
                    <th className="p-2 w-16"></th>
                  </tr>
                </thead>
                <tbody>
                  {inputs.slice(0, 50).map((inp, i) => (
                    <tr key={inp.id} className="border-b last:border-0 hover:bg-slate-50/80 transition-colors">
                      <td className="p-2 text-center">
                        <input
                          type="checkbox"
                          checked={selectedInputIds.has(inp.id)}
                          onChange={() => toggleInputSelection(inp.id)}
                          className="rounded border-slate-300 text-primary-600 focus:ring-primary-500"
                        />
                      </td>
                      <td className="p-2 text-slate-400">{i + 1}</td>
                      <td className="p-2 truncate max-w-md">
                        {inp.input_text.slice(0, 120)}
                        {inp.input_text.length > 120 ? "..." : ""}
                      </td>
                      <td className="p-2">
                        <Badge variant="neutral">{inp.category}</Badge>
                      </td>
                      <td className="p-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-danger-500 hover:text-danger-700"
                          onClick={() => handleDeleteInput(inp.id)}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {inputs.length > 50 && (
                <p className="text-xs text-slate-400 p-2">
                  Showing 50 of {inputs.length} inputs
                </p>
              )}
            </Card>
          </>
        ) : (
          <EmptyState
            icon={FlaskConical}
            title="No test inputs"
            description="Generate test inputs or add them manually to get started."
          />
        )}
      </div>

      {/* Regression Set Management */}
      <div className="mb-8">
        <div className="flex items-center gap-3 mb-3">
          <h2 className="text-lg font-semibold">Regression Set</h2>
          {liveSet && (
            <Badge variant="live" className="rounded-full">
              {liveSet.version_label} &middot; {liveSet.input_count} inputs
            </Badge>
          )}
          {draftSet && (
            <Badge variant="draft" className="rounded-full">
              {draftSet.version_label} draft &middot; {draftSet.input_count} inputs
            </Badge>
          )}
        </div>

        <Card>
          {/* Tab bar */}
          <div className="px-4 pt-2">
            <Tabs
              tabs={regTabs}
              activeTab={regTab}
              onTabChange={(key) => setRegTab(key as RegTab)}
            />
          </div>

          <div className="p-4">
            {/* Live / Draft view */}
            {(regTab === "live" || regTab === "draft") && (
              <>
                {viewingSet ? (
                  <>
                    <div className="flex items-center gap-2 mb-3 text-xs text-slate-500">
                      <span>{viewingSet.source_description}</span>
                      <span>&middot;</span>
                      <span>{new Date(viewingSet.created_at).toLocaleString()}</span>
                    </div>

                    {/* Input table */}
                    <Card className="max-h-80 overflow-auto mb-3">
                      <table className="w-full text-sm">
                        <thead className="bg-slate-50 border-b sticky top-0">
                          <tr>
                            <th className="text-left p-2 font-medium w-8">#</th>
                            <th className="text-left p-2 font-medium">Input</th>
                            <th className="text-left p-2 font-medium w-24">Category</th>
                            {regTab === "draft" && <th className="p-2 w-24"></th>}
                          </tr>
                        </thead>
                        <tbody>
                          {viewingSet.inputs.map((inp, i) => (
                            <tr key={i} className="border-b last:border-0 hover:bg-slate-50/80 transition-colors">
                              <td className="p-2 text-slate-400">{i + 1}</td>
                              <td className="p-2">
                                {editingRegIdx === i && regTab === "draft" ? (
                                  <div className="flex gap-2">
                                    <input
                                      value={editingRegText}
                                      onChange={(e) => setEditingRegText(e.target.value)}
                                      className="flex-1 px-2 py-1 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-primary-500/30 focus:border-primary-300 focus:outline-none"
                                      onKeyDown={(e) => e.key === "Enter" && handleSaveRegEdit(i)}
                                    />
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="text-primary-600 hover:text-primary-700"
                                      onClick={() => handleSaveRegEdit(i)}
                                    >
                                      Save
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      onClick={() => setEditingRegIdx(null)}
                                    >
                                      Cancel
                                    </Button>
                                  </div>
                                ) : (
                                  <span className="truncate max-w-md block">
                                    {inp.input_text.slice(0, 120)}
                                    {inp.input_text.length > 120 ? "..." : ""}
                                  </span>
                                )}
                              </td>
                              <td className="p-2">
                                <Badge variant="neutral">{inp.category}</Badge>
                              </td>
                              {regTab === "draft" && (
                                <td className="p-2 flex gap-2">
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="text-primary-600 hover:text-primary-700"
                                    onClick={() => {
                                      setEditingRegIdx(i);
                                      setEditingRegText(inp.input_text);
                                    }}
                                  >
                                    Edit
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="text-danger-500 hover:text-danger-700"
                                    onClick={() => handleRemoveRegInput(i)}
                                  >
                                    Remove
                                  </Button>
                                </td>
                              )}
                            </tr>
                          ))}
                          {viewingSet.inputs.length === 0 && (
                            <tr>
                              <td colSpan={regTab === "draft" ? 4 : 3} className="p-4 text-center text-sm text-slate-400">
                                No inputs in this set. Add inputs below or import from test inputs.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </Card>

                    {/* Add input (draft only) */}
                    {regTab === "draft" && (
                      <div className="flex gap-2 mb-3">
                        <input
                          value={regNewInput}
                          onChange={(e) => setRegNewInput(e.target.value)}
                          placeholder="Add input to regression set..."
                          className="flex-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-primary-500/30 focus:border-primary-300 focus:outline-none"
                          onKeyDown={(e) => e.key === "Enter" && handleAddRegInput()}
                        />
                        <select
                          value={regNewCategory}
                          onChange={(e) => setRegNewCategory(e.target.value)}
                          className="px-2 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-primary-500/30 focus:border-primary-300 focus:outline-none"
                        >
                          <option value="general">general</option>
                          <option value="email">email</option>
                          <option value="essay">essay</option>
                          <option value="technical">technical</option>
                          <option value="creative">creative</option>
                          <option value="business">business</option>
                          <option value="social">social</option>
                          <option value="casual">casual</option>
                          <option value="formal">formal</option>
                        </select>
                        <Button variant="secondary" size="md" onClick={handleAddRegInput}>
                          Add
                        </Button>
                      </div>
                    )}
                  </>
                ) : (
                  <EmptyState
                    icon={FlaskConical}
                    title={regTab === "live" ? "No live regression set" : "No draft regression set"}
                    description={regTab === "live" ? "Create a draft and promote it to live." : "Create a draft from the live set or import from test inputs."}
                  />
                )}

                {/* Action buttons */}
                <div className="flex gap-2 flex-wrap">
                  {regTab === "live" && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handleCreateDraft(liveSet?.id)}
                      disabled={regSaving || !!draftSet}
                    >
                      {liveSet ? "Create Draft from Live" : "Create New Draft"}
                    </Button>
                  )}
                  {!draftSet && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={handleImportFromTestInputs}
                      disabled={regSaving}
                    >
                      <Download className="w-3.5 h-3.5" />
                      Import from Test Inputs
                    </Button>
                  )}
                  {regTab === "draft" && draftSet && (
                    <>
                      <Button
                        variant="success"
                        size="sm"
                        onClick={() => setConfirmPromote(true)}
                        disabled={regPromoting || draftSet.input_count === 0}
                      >
                        <ArrowUpCircle className="w-3.5 h-3.5" />
                        {regPromoting ? "Promoting..." : "Promote to Live"}
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => setConfirmDiscard(true)}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Discard Draft
                      </Button>
                    </>
                  )}
                </div>
              </>
            )}

            {/* Archive view */}
            {regTab === "archive" && (
              <>
                {archivedSets.length === 0 ? (
                  <EmptyState
                    icon={FlaskConical}
                    title="No archived regression sets"
                    description="Archived sets will appear here when you promote a new version."
                  />
                ) : (
                  <div className="space-y-2">
                    {archivedSets.map((set) => (
                      <Card key={set.id} hover>
                        <div
                          className="flex items-center justify-between p-3 cursor-pointer"
                          onClick={() => setExpandedArchiveId(expandedArchiveId === set.id ? null : set.id)}
                        >
                          <div className="flex items-center gap-3">
                            {expandedArchiveId === set.id ? (
                              <ChevronDown className="w-4 h-4 text-slate-400" />
                            ) : (
                              <ChevronRight className="w-4 h-4 text-slate-400" />
                            )}
                            <Badge variant="archived">{set.version_label}</Badge>
                            <span className="text-xs text-slate-500">{set.input_count} inputs</span>
                            <span className="text-xs text-slate-400">{set.source_description}</span>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="text-xs text-slate-400">
                              {set.archived_at ? new Date(set.archived_at).toLocaleDateString() : ""}
                            </span>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCreateDraft(set.id);
                              }}
                              disabled={!!draftSet || regSaving}
                            >
                              Restore as Draft
                            </Button>
                          </div>
                        </div>
                        {expandedArchiveId === set.id && (
                          <div className="border-t p-3 max-h-40 overflow-auto animate-fade-in">
                            <table className="w-full text-xs">
                              <tbody>
                                {set.inputs.map((inp, i) => (
                                  <tr key={i} className="border-b last:border-0 hover:bg-slate-50/80 transition-colors">
                                    <td className="p-1 text-slate-400 w-6">{i + 1}</td>
                                    <td className="p-1">{inp.input_text.slice(0, 100)}{inp.input_text.length > 100 ? "..." : ""}</td>
                                    <td className="p-1 w-16"><Badge variant="neutral">{inp.category}</Badge></td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </Card>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </Card>
      </div>

      {/* Run selector */}
      {runs.length > 0 && (
        <div className="mb-4">
          <h2 className="text-lg font-semibold mb-2">Test Runs</h2>
          <div className="flex gap-2 flex-wrap">
            {runs.map((run) => (
              <button
                key={run.id}
                onClick={() => loadResults(run.id)}
                className={`px-3 py-1.5 rounded-lg text-sm border transition-colors ${
                  selectedRunId === run.id
                    ? "bg-primary-600 text-white border-primary-600"
                    : "bg-white hover:bg-slate-50 border-slate-300"
                }`}
              >
                Run #{run.id} ({run.status})
                {run.version_label && (
                  <Badge variant="info" className="ml-1">
                    {run.version_label}
                  </Badge>
                )}{" "}
                <span className="text-xs opacity-70">
                  {new Date(run.created_at).toLocaleDateString()}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Results */}
      {results.length > 0 && (
        <div>
          {avgScore && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-4">
              <Card accent="primary" className="p-4">
                <div className="text-sm text-slate-500">Avg Adherence</div>
                <div className="flex items-center gap-2">
                  <ScoreRing score={parseFloat(avgScore)} size={36} />
                  <span className="text-2xl font-bold">{avgScore}/100</span>
                </div>
              </Card>
              <Card accent="success" className="p-4">
                <div className="text-sm text-slate-500">
                  Pass (Score &gt;= 70)
                </div>
                <div className="text-2xl font-bold text-success-600">
                  {passCount}/{scoredResults.length}
                </div>
              </Card>
              <Card className="p-4">
                <div className="text-sm text-slate-500">Total Results</div>
                <div className="text-2xl font-bold">{results.length}</div>
              </Card>
            </div>
          )}

          <Card className="overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b">
                <tr>
                  <th className="text-left p-3 font-medium w-8">#</th>
                  <th className="text-left p-3 font-medium">Input</th>
                  <th className="text-left p-3 font-medium">Output</th>
                  <th className="text-left p-3 font-medium w-24">Score</th>
                </tr>
              </thead>
              <tbody>
                {results.map((r, i) => (
                  <Fragment key={r.id}>
                    <tr
                      className="border-b cursor-pointer hover:bg-slate-50/80 transition-colors"
                      onClick={() =>
                        setExpandedRow(expandedRow === i ? null : i)
                      }
                    >
                      <td className="p-3 text-slate-400">{i + 1}</td>
                      <td className="p-3 max-w-xs truncate">
                        {r.input_text.slice(0, 80)}
                        {r.input_text.length > 80 ? "..." : ""}
                      </td>
                      <td className="p-3 max-w-xs truncate">
                        {r.output_text.slice(0, 80)}
                        {r.output_text.length > 80 ? "..." : ""}
                      </td>
                      <td className="p-3">
                        {r.adherence_score !== null ? (
                          <div className="flex items-center gap-2">
                            <ScoreRing score={r.adherence_score} size={24} strokeWidth={2.5} />
                            <span className={`font-semibold ${
                              r.adherence_score >= 70 ? "text-success-600" : r.adherence_score >= 40 ? "text-warning-600" : "text-danger-600"
                            }`}>{r.adherence_score}</span>
                          </div>
                        ) : (
                          <span className="text-slate-400">--</span>
                        )}
                      </td>
                    </tr>
                    {expandedRow === i && (
                      <tr className="border-b">
                        <td colSpan={4} className="p-4 bg-slate-50 animate-fade-in">
                          <div className="grid grid-cols-2 gap-4 mb-3">
                            <div>
                              <p className="text-xs font-semibold text-slate-500 mb-1">
                                Full Input
                              </p>
                              <p className="text-sm whitespace-pre-wrap bg-white p-3 rounded border">
                                {r.input_text}
                              </p>
                            </div>
                            <div>
                              <p className="text-xs font-semibold text-slate-500 mb-1">
                                Full Output
                              </p>
                              <p className="text-sm whitespace-pre-wrap bg-white p-3 rounded border">
                                {r.output_text}
                              </p>
                            </div>
                          </div>
                          {r.judge_reasoning && (
                            <div>
                              <p className="text-xs font-semibold text-slate-500 mb-1">
                                Judge Reasoning
                              </p>
                              <p className="text-sm bg-white p-3 rounded border">
                                {r.judge_reasoning}
                              </p>
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      )}
    </div>
  );
}
