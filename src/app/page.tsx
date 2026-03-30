"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { Settings, ThumbsUp, ThumbsDown, Copy, Check, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";

export default function Home() {
  const [input, setInput] = useState("");
  const [result, setResult] = useState<{
    id: number;
    original: string;
    rewritten: string;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [feedbackGiven, setFeedbackGiven] = useState<"up" | "down" | null>(null);
  const [showModal, setShowModal] = useState<"up" | "down" | null>(null);
  const [comment, setComment] = useState("");
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [copied, setCopied] = useState(false);
  const { toast } = useToast();

  // Stable ref for Cmd+Enter handler to avoid re-renders
  const handleRewriteRef = useRef(handleRewrite);
  handleRewriteRef.current = handleRewrite;
  const inputRef = useRef(input);
  inputRef.current = input;
  const loadingRef = useRef(loading);
  loadingRef.current = loading;

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        if (inputRef.current.trim() && !loadingRef.current) {
          handleRewriteRef.current();
        }
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  async function handleCopy() {
    if (!result) return;
    await navigator.clipboard.writeText(result.rewritten);
    setCopied(true);
    toast("Copied to clipboard");
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleRewrite() {
    if (!input.trim()) return;
    setLoading(true);
    setResult(null);
    setFeedbackGiven(null);
    setShowModal(null);
    setComment("");
    setCopied(false);
    try {
      const res = await fetch("/api/rewrite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: input }),
      });
      const data = await res.json();
      if (res.ok) {
        setResult(data);
      } else {
        toast(data.error || "Failed to rewrite", "error");
      }
    } catch {
      toast("Network error", "error");
    } finally {
      setLoading(false);
    }
  }

  function handleThumbClick(type: "up" | "down") {
    if (!result || feedbackGiven) return;
    setShowModal(type);
    setComment("");
  }

  async function submitFeedback() {
    if (!result || !showModal) return;
    setSubmittingFeedback(true);
    try {
      await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rewrite_id: result.id,
          type: showModal,
          comment: comment.trim(),
        }),
      });
      setFeedbackGiven(showModal);
      setShowModal(null);
      setComment("");
      toast("Thanks for the feedback!");
    } catch {
      // ignore
    } finally {
      setSubmittingFeedback(false);
    }
  }

  function skipFeedback() {
    if (!result || !showModal) return;
    fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rewrite_id: result.id,
        type: showModal,
        comment: "",
      }),
    });
    setFeedbackGiven(showModal);
    setShowModal(null);
    setComment("");
    toast("Thanks for the feedback!");
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex justify-between items-center mb-10">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-primary-600 flex items-center justify-center shadow-sm">
            <Sparkles className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Text Rewriter</h1>
            <p className="text-xs text-slate-500">AI-powered text improvement</p>
          </div>
        </div>
        <Link
          href="/admin"
          className="flex items-center gap-2 text-sm text-slate-500 hover:text-slate-900 transition-colors"
          aria-label="Admin Dashboard"
        >
          <Settings className="w-4 h-4" />
          <span className="hidden sm:inline">Admin</span>
        </Link>
      </div>

      {/* Input */}
      <div className="mb-8">
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden focus-within:ring-2 focus-within:ring-primary-500/30 focus-within:border-primary-300 transition-all">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Enter text to rewrite..."
            className="w-full h-40 p-4 text-base resize-y border-0 focus:outline-none focus:ring-0"
          />
        </div>
        <div className="flex items-center gap-3 mt-3">
          <Button
            size="lg"
            onClick={handleRewrite}
            disabled={loading || !input.trim()}
          >
            <Sparkles className="w-4 h-4" />
            {loading ? "Rewriting..." : "Rewrite"}
          </Button>
          <span className="text-xs text-slate-400 hidden sm:inline">
            {navigator.platform?.includes("Mac") ? "\u2318" : "Ctrl"}+Enter
          </span>
        </div>
      </div>

      {/* Loading */}
      {loading && (
        <div className="flex items-center justify-center py-16 animate-fade-in">
          <Spinner size="lg" label="Rewriting your text..." />
        </div>
      )}

      {/* Results */}
      {result && (
        <div className="animate-slide-up">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Original */}
            <div>
              <h2 className="text-sm font-medium text-slate-500 mb-2">Original</h2>
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl whitespace-pre-wrap min-h-[120px] text-sm text-slate-700">
                {result.original}
              </div>
            </div>

            {/* Rewritten */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h2 className="text-sm font-medium text-primary-600">Rewritten</h2>
                <button
                  onClick={handleCopy}
                  className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-md"
                  aria-label="Copy rewritten text"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-success-600" />
                      <span className="text-success-600">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
              <div className="p-4 bg-white border border-primary-200/60 border-l-3 border-l-primary-400 rounded-xl whitespace-pre-wrap min-h-[120px] text-sm shadow-sm">
                {result.rewritten}
              </div>
            </div>
          </div>

          {/* Feedback */}
          <div className="flex items-center gap-3 mt-5">
            <span className="text-sm text-slate-500">Rate this rewrite:</span>
            <button
              onClick={() => handleThumbClick("up")}
              disabled={feedbackGiven !== null}
              className={`p-2 rounded-lg border transition-all ${
                feedbackGiven === "up"
                  ? "bg-success-100 border-success-400 text-success-700 scale-110"
                  : feedbackGiven
                    ? "opacity-40 cursor-not-allowed border-slate-200"
                    : "hover:bg-success-50 hover:border-success-300 hover:scale-110 border-slate-200"
              }`}
              aria-label="Thumbs up"
            >
              <ThumbsUp className="w-4 h-4" />
            </button>
            <button
              onClick={() => handleThumbClick("down")}
              disabled={feedbackGiven !== null}
              className={`p-2 rounded-lg border transition-all ${
                feedbackGiven === "down"
                  ? "bg-danger-100 border-danger-400 text-danger-700 scale-110"
                  : feedbackGiven
                    ? "opacity-40 cursor-not-allowed border-slate-200"
                    : "hover:bg-danger-50 hover:border-danger-300 hover:scale-110 border-slate-200"
              }`}
              aria-label="Thumbs down"
            >
              <ThumbsDown className="w-4 h-4" />
            </button>
            {feedbackGiven && (
              <span className="text-sm text-slate-500 animate-fade-in">
                Thanks for the feedback!
              </span>
            )}
          </div>
        </div>
      )}

      {/* Feedback Modal */}
      <Modal open={showModal !== null} onClose={() => setShowModal(null)}>
        <div className="p-6">
          <div className="flex items-center gap-3 mb-4">
            <div
              className={`w-8 h-8 rounded-full flex items-center justify-center ${
                showModal === "up" ? "bg-success-100" : "bg-danger-100"
              }`}
            >
              {showModal === "up" ? (
                <ThumbsUp className="w-4 h-4 text-success-600" />
              ) : (
                <ThumbsDown className="w-4 h-4 text-danger-600" />
              )}
            </div>
            <h3 className="text-base font-semibold">
              {showModal === "up"
                ? "What did you like?"
                : "What could be improved?"}
            </h3>
          </div>
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={3}
            autoFocus
            className="w-full p-3 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-primary-500/30 focus:border-primary-300 focus:outline-none resize-none"
            placeholder="Optional — tell us more..."
          />
          <div className="flex justify-end gap-2 mt-4">
            <Button variant="ghost" size="md" onClick={skipFeedback}>
              Skip
            </Button>
            <Button
              size="md"
              onClick={submitFeedback}
              disabled={submittingFeedback}
            >
              {submittingFeedback ? "Sending..." : "Submit"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
