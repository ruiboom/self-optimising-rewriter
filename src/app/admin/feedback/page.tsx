"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, UploadCloud, MessageCircle, Lightbulb, Merge } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";

interface Recommendation {
  title: string;
  description: string;
  implementationPrompt: string;
}

interface FeedbackRow {
  id: number;
  rewrite_id: number;
  type: "up" | "down";
  comment: string;
  created_at: string;
  original_text: string | null;
  rewritten_text: string | null;
}

export default function FeedbackPage() {
  const { toast } = useToast();
  const [typeFilter, setTypeFilter] = useState<"" | "up" | "down">("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [feedbackRows, setFeedbackRows] = useState<FeedbackRow[]>([]);
  const [expandedFeedbackId, setExpandedFeedbackId] = useState<number | null>(null);
  const [pastedText, setPastedText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);
  const [implementing, setImplementing] = useState<number | null>(null);
  const [implementedIndex, setImplementedIndex] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Merge workflow state
  const [selectedRecs, setSelectedRecs] = useState<Set<number>>(new Set());
  const [merging, setMerging] = useState(false);
  const [mergedPrompt, setMergedPrompt] = useState<string | null>(null);
  const [implementingMerged, setImplementingMerged] = useState(false);
  const [mergedImplemented, setMergedImplemented] = useState(false);

  // Confirm dialog state
  const [confirmImplement, setConfirmImplement] = useState<{type: 'single' | 'merged', index?: number} | null>(null);

  const loadFeedback = useCallback(async () => {
    const params = new URLSearchParams();
    if (typeFilter) params.set("type", typeFilter);
    if (dateFrom) params.set("from", dateFrom);
    if (dateTo) params.set("to", dateTo);
    const res = await fetch("/api/feedback?" + params.toString());
    setFeedbackRows(await res.json());
  }, [typeFilter, dateFrom, dateTo]);

  useEffect(() => {
    loadFeedback();
  }, [loadFeedback]);

  const hasExternalFeedback = pastedText.trim() || file;

  async function handleAnalyse() {
    setLoading(true);
    setRecommendations([]);
    setSelectedRecs(new Set());
    setMergedPrompt(null);
    setMergedImplemented(false);
    try {
      const formData = new FormData();
      if (file) {
        formData.append("file", file);
      } else if (pastedText.trim()) {
        formData.append("text", pastedText);
      } else {
        const withComments = feedbackRows.filter((r) => r.comment);
        if (withComments.length === 0) {
          toast("No feedback with comments to analyse. Paste feedback, upload a file, or collect more user feedback.", "error");
          setLoading(false);
          return;
        }
        const dbText = withComments
          .map((r) => "[" + (r.type === "up" ? "POSITIVE" : "NEGATIVE") + "] " + r.comment)
          .join("\n\n");
        formData.append("text", dbText);
      }
      const res = await fetch("/api/feedback-analysis", { method: "POST", body: formData });
      const data = await res.json();
      if (res.ok && data.recommendations) {
        setRecommendations(data.recommendations);
      } else {
        toast(data.error || "Analysis failed", "error");
      }
    } catch {
      toast("Network error", "error");
    } finally {
      setLoading(false);
    }
  }

  function toggleRecSelection(idx: number) {
    setSelectedRecs((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx); else next.add(idx);
      return next;
    });
    setMergedPrompt(null);
    setMergedImplemented(false);
  }

  function selectAllRecs() {
    setSelectedRecs(new Set(recommendations.map((_, i) => i)));
    setMergedPrompt(null);
    setMergedImplemented(false);
  }

  function deselectAllRecs() {
    setSelectedRecs(new Set());
    setMergedPrompt(null);
    setMergedImplemented(false);
  }

  async function handleMerge() {
    if (selectedRecs.size === 0) return;
    setMerging(true);
    setMergedPrompt(null);
    setMergedImplemented(false);
    try {
      const selected = [...selectedRecs].sort((a, b) => a - b).map((i) => ({
        title: recommendations[i].title,
        implementationPrompt: recommendations[i].implementationPrompt,
      }));
      const res = await fetch("/api/prompt-versions/merge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recommendations: selected }),
      });
      const data = await res.json();
      if (res.ok) {
        setMergedPrompt(data.mergedPrompt);
      } else {
        toast(data.error || "Failed to merge", "error");
      }
    } catch {
      toast("Network error", "error");
    } finally {
      setMerging(false);
    }
  }

  async function handleImplementMerged() {
    if (!mergedPrompt) return;
    setImplementingMerged(true);
    try {
      const selectedTitles = [...selectedRecs].sort((a, b) => a - b).map((i) => recommendations[i].title);
      const res = await fetch("/api/prompt-versions/implement", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          implementationPrompt: mergedPrompt,
          recommendationTitle: `Merged: ${selectedTitles.join(", ")}`,
        }),
      });
      if (res.ok) {
        setMergedImplemented(true);
      } else {
        const data = await res.json();
        toast(data.error || "Failed to implement", "error");
      }
    } catch {
      toast("Network error", "error");
    } finally {
      setImplementingMerged(false);
    }
  }

  async function handleImplementSingle(i: number) {
    const rec = recommendations[i];
    setImplementing(i);
    try {
      const res = await fetch("/api/prompt-versions/implement", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          implementationPrompt: rec.implementationPrompt,
          recommendationTitle: rec.title,
        }),
      });
      if (res.ok) {
        setImplementedIndex(i);
      } else {
        const data = await res.json();
        toast(data.error || "Failed to implement", "error");
      }
    } catch {
      toast("Network error", "error");
    } finally {
      setImplementing(null);
    }
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    const droppedFile = e.dataTransfer.files[0];
    if (droppedFile) setFile(droppedFile);
  }

  return (
    <div>
      <PageHeader
        title="Feedback"
        breadcrumb="Feedback"
        description="Review user feedback, analyse patterns, and generate improvement recommendations."
      />

      <div className="mb-8">
        <div className="flex items-end gap-4 mb-3">
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Type</label>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as "" | "up" | "down")}
              className="px-3 py-1.5 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-primary-500/30 focus:border-primary-300 focus:outline-none"
            >
              <option value="">All</option>
              <option value="up">Positive</option>
              <option value="down">Negative</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">From</label>
            <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="px-3 py-1.5 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-primary-500/30 focus:border-primary-300 focus:outline-none" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">To</label>
            <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="px-3 py-1.5 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-primary-500/30 focus:border-primary-300 focus:outline-none" />
          </div>
          {(typeFilter || dateFrom || dateTo) && (
            <Button variant="ghost" size="sm" onClick={() => { setTypeFilter(""); setDateFrom(""); setDateTo(""); }}>
              Clear filters
            </Button>
          )}
        </div>

        {feedbackRows.length === 0 ? (
          <EmptyState
            icon={MessageCircle}
            title="No feedback yet"
            description="Feedback will appear here as users rate rewrites."
          />
        ) : (
          <Card className="overflow-hidden max-h-80 overflow-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b sticky top-0">
                <tr>
                  <th className="text-left p-2 font-medium w-16">Type</th>
                  <th className="text-left p-2 font-medium">Comment</th>
                  <th className="text-left p-2 font-medium w-36">Date</th>
                </tr>
              </thead>
              <tbody>
                {feedbackRows.map((row) => (
                  <React.Fragment key={row.id}>
                    <tr
                      className="border-b last:border-0 cursor-pointer hover:bg-slate-50"
                      onClick={() => setExpandedFeedbackId(expandedFeedbackId === row.id ? null : row.id)}
                    >
                      <td className="p-2">
                        <Badge variant={row.type === "up" ? "success" : "danger"}>
                          {row.type === "up" ? "+" : "-"}
                        </Badge>
                      </td>
                      <td className="p-2 text-slate-700">
                        {row.comment || <span className="text-slate-400 italic">No comment</span>}
                      </td>
                      <td className="p-2 text-slate-500 text-xs">
                        {new Date(row.created_at).toLocaleString()}
                      </td>
                    </tr>
                    {expandedFeedbackId === row.id && (
                      <tr className="border-b animate-fade-in">
                        <td colSpan={3} className="p-3 bg-slate-50">
                          <div className="grid grid-cols-2 gap-3 text-xs">
                            <div>
                              <p className="font-semibold text-slate-500 mb-1">Original</p>
                              <p className="bg-white p-2 rounded border whitespace-pre-wrap">{row.original_text || "-"}</p>
                            </div>
                            <div>
                              <p className="font-semibold text-slate-500 mb-1">Rewritten</p>
                              <p className="bg-white p-2 rounded border whitespace-pre-wrap">{row.rewritten_text || "-"}</p>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </Card>
        )}
        <p className="text-xs text-slate-400 mt-1">{feedbackRows.length} feedback entries</p>
      </div>

      <h2 className="text-lg font-semibold mb-4">Analyse Feedback</h2>

      <div className="grid grid-cols-2 gap-6 mb-6">
        <div>
          <h3 className="text-sm font-semibold text-slate-600 mb-2">Paste Feedback</h3>
          <textarea
            value={pastedText}
            onChange={(e) => { setPastedText(e.target.value); setFile(null); }}
            rows={6}
            className="w-full p-3 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-primary-500/30 focus:border-primary-300 focus:outline-none"
            placeholder="Paste user feedback here..."
          />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-slate-600 mb-2">Or Upload File</h3>
          <div
            onDrop={handleDrop}
            onDragOver={(e) => e.preventDefault()}
            onClick={() => fileInputRef.current?.click()}
            className="border-2 border-dashed border-slate-300 rounded-lg p-6 text-center cursor-pointer hover:border-primary-400 hover:bg-primary-50 transition h-[calc(100%-28px)] flex flex-col items-center justify-center"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.txt,.md,.docx,.xlsx,.xls"
              className="hidden"
              onChange={(e) => { if (e.target.files?.[0]) { setFile(e.target.files[0]); setPastedText(""); } }}
            />
            {file ? (
              <div>
                <p className="font-medium">{file.name}</p>
                <p className="text-sm text-slate-500">{(file.size / 1024).toFixed(1)} KB</p>
              </div>
            ) : (
              <div>
                <UploadCloud className="w-8 h-8 text-slate-300 mb-2 mx-auto" />
                <p className="text-slate-500 mb-1 text-sm">Drop a file here or click to browse</p>
                <p className="text-xs text-slate-400">CSV, TXT, MD, DOCX, XLSX</p>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-4 mb-2">
        <Button size="lg" onClick={handleAnalyse} disabled={loading}>
          {loading ? "Analysing..." : "Analyse Feedback"}
        </Button>
        {!hasExternalFeedback && (
          <span className="text-xs text-slate-400">
            {"No pasted/uploaded text - will analyse "}
            {feedbackRows.filter((r) => r.comment).length}
            {" filtered DB comments"}
          </span>
        )}
      </div>

      {loading && (
        <div className="mt-4">
          <Spinner label="Analysing feedback patterns..." />
        </div>
      )}

      {recommendations.length > 0 && (
        <div className="mt-8 animate-fade-in">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold">Recommendations ({recommendations.length})</h2>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={selectAllRecs}>
                Select All
              </Button>
              <Button variant="ghost" size="sm" onClick={deselectAllRecs}>
                Deselect All
              </Button>
              {selectedRecs.size >= 1 && (
                <Button size="sm" onClick={handleMerge} disabled={merging}>
                  <Merge className="w-3.5 h-3.5" />
                  {merging ? "Merging..." : `Merge ${selectedRecs.size} Selected`}
                </Button>
              )}
            </div>
          </div>

          {merging && (
            <div className="flex items-center mb-4 p-3 bg-primary-50 border border-primary-200 rounded-lg">
              <Spinner size="sm" />
              <span className="ml-2 text-sm text-primary-700">Merging selected recommendations into a single implementation prompt...</span>
            </div>
          )}

          <div className="space-y-3">
            {recommendations.map((rec, i) => (
              <Card key={i} className={`overflow-hidden ${selectedRecs.has(i) ? "border-primary-300 ring-1 ring-primary-200" : ""}`}>
                <div className="flex items-start">
                  <div className="pt-4 pl-4 pr-2">
                    <input
                      type="checkbox"
                      checked={selectedRecs.has(i)}
                      onChange={() => toggleRecSelection(i)}
                      className="rounded border-slate-300 text-primary-600 focus:ring-primary-500"
                    />
                  </div>
                  <button
                    onClick={() => setExpandedIndex(expandedIndex === i ? null : i)}
                    className="flex-1 text-left p-4 pl-2 flex justify-between items-start hover:bg-slate-50"
                  >
                    <div>
                      <h3 className="font-semibold">{rec.title}</h3>
                      <p className="text-sm text-slate-600 mt-1">{rec.description}</p>
                    </div>
                    {expandedIndex === i ? <ChevronDown className="w-4 h-4 text-slate-400 ml-4" /> : <ChevronRight className="w-4 h-4 text-slate-400 ml-4" />}
                  </button>
                </div>
                {expandedIndex === i && (
                  <div className="px-4 pb-4 border-t bg-slate-50 animate-fade-in">
                    <p className="text-xs font-semibold text-slate-500 mt-3 mb-2">Implementation Prompt</p>
                    <pre className="text-sm bg-white border rounded p-3 whitespace-pre-wrap">{rec.implementationPrompt}</pre>
                    <div className="mt-3 flex items-center gap-3">
                      {implementedIndex === i ? (
                        <Link href="/admin/prompts?tab=draft">
                          <Button variant="success" size="md">
                            Draft created — View Draft
                          </Button>
                        </Link>
                      ) : (
                        <Button
                          size="md"
                          onClick={() => setConfirmImplement({ type: 'single', index: i })}
                          disabled={implementing !== null}
                        >
                          {implementing === i ? (
                            <span className="flex items-center gap-2">
                              <Spinner size="sm" />
                              Implementing...
                            </span>
                          ) : (
                            "Implement Single"
                          )}
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </Card>
            ))}
          </div>

          {/* Merged Prompt Section */}
          {mergedPrompt && (
            <div className="mt-6 bg-primary-50 border border-primary-200 rounded-lg p-4 animate-fade-in">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-semibold text-primary-800">
                  Merged Implementation Prompt
                  <span className="ml-2 text-xs font-normal text-primary-600">
                    ({selectedRecs.size} recommendation{selectedRecs.size !== 1 ? "s" : ""} combined)
                  </span>
                </h3>
              </div>
              <pre className="text-sm bg-white border border-primary-200 rounded p-3 whitespace-pre-wrap mb-4 max-h-60 overflow-auto">
                {mergedPrompt}
              </pre>
              <div className="flex items-center gap-3">
                {mergedImplemented ? (
                  <Link href="/admin/prompts?tab=draft">
                    <Button variant="success" size="md">
                      Draft created — View Draft
                    </Button>
                  </Link>
                ) : (
                  <Button
                    size="md"
                    onClick={() => setConfirmImplement({ type: 'merged' })}
                    disabled={implementingMerged}
                  >
                    {implementingMerged ? (
                      <span className="flex items-center gap-2">
                        <Spinner size="sm" />
                        Implementing Merged...
                      </span>
                    ) : (
                      "Implement Merged"
                    )}
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirmImplement !== null}
        onClose={() => setConfirmImplement(null)}
        onConfirm={() => {
          if (confirmImplement?.type === 'single' && confirmImplement.index !== undefined) {
            handleImplementSingle(confirmImplement.index);
          } else if (confirmImplement?.type === 'merged') {
            handleImplementMerged();
          }
        }}
        title="Create Draft from Implementation"
        description={
          confirmImplement?.type === 'merged'
            ? "This will create a new draft from the live prompts with all selected recommendations merged. Any existing draft will be archived."
            : "This will create a new draft from the live prompts with this single recommendation applied. Any existing draft will be archived."
        }
        confirmLabel="Continue"
        danger={false}
      />
    </div>
  );
}
