"use client";

import React, { useState, useEffect, useCallback } from "react";
import { FileText, ThumbsUp, ThumbsDown, PenLine } from "lucide-react";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { SkeletonCard, SkeletonTable } from "@/components/ui/skeleton";

interface UsageData {
  totalRewrites: number;
  recentRewrites: Array<{
    id: number;
    original_text: string;
    rewritten_text: string;
    created_at: string;
  }>;
  feedback: {
    thumbsUp: number;
    thumbsDown: number;
    total: number;
    thumbsUpPct: number;
    thumbsDownPct: number;
  };
}

export default function UsagePage() {
  const [data, setData] = useState<UsageData | null>(null);
  const [expandedRow, setExpandedRow] = useState<number | null>(null);

  const loadData = useCallback(async () => {
    const res = await fetch("/api/usage");
    setData(await res.json());
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (!data) {
    return (
      <div>
        <PageHeader
          title="Usage Dashboard"
          breadcrumb="Usage"
          description="Monitor rewrite volume, feedback trends, and recent activity."
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
        <SkeletonTable rows={5} />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Usage Dashboard"
        breadcrumb="Usage"
        description="Monitor rewrite volume, feedback trends, and recent activity."
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-8">
        <Card accent="primary" className="p-5">
          <div className="flex items-center justify-between mb-1">
            <span className="text-sm text-slate-500">Total Rewrites</span>
            <FileText className="w-4 h-4 text-slate-300" />
          </div>
          <div className="text-3xl font-bold tracking-tight">{data.totalRewrites}</div>
        </Card>
        <Card accent="success" className="p-5">
          <div className="flex items-center justify-between mb-1">
            <span className="text-sm text-slate-500">Thumbs Up</span>
            <ThumbsUp className="w-4 h-4 text-slate-300" />
          </div>
          <div className="text-3xl font-bold tracking-tight text-success-600">
            {data.feedback.thumbsUp}
            <span className="text-sm font-normal text-slate-400 ml-2">
              ({data.feedback.thumbsUpPct}%)
            </span>
          </div>
        </Card>
        <Card accent="danger" className="p-5">
          <div className="flex items-center justify-between mb-1">
            <span className="text-sm text-slate-500">Thumbs Down</span>
            <ThumbsDown className="w-4 h-4 text-slate-300" />
          </div>
          <div className="text-3xl font-bold tracking-tight text-danger-600">
            {data.feedback.thumbsDown}
            <span className="text-sm font-normal text-slate-400 ml-2">
              ({data.feedback.thumbsDownPct}%)
            </span>
          </div>
        </Card>
      </div>

      {data.feedback.total > 0 && (
        <div className="mb-8">
          <div className="h-3 bg-slate-100 rounded-full overflow-hidden flex">
            <div
              className="bg-success-500 h-full rounded-l-full transition-all duration-700"
              style={{ width: `${data.feedback.thumbsUpPct}%` }}
            />
            <div
              className="bg-danger-500 h-full rounded-r-full transition-all duration-700"
              style={{ width: `${data.feedback.thumbsDownPct}%` }}
            />
          </div>
          <div className="flex justify-between text-xs text-slate-500 mt-1.5">
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-success-500 inline-block" />
              Positive ({data.feedback.thumbsUpPct}%)
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-danger-500 inline-block" />
              Negative ({data.feedback.thumbsDownPct}%)
            </span>
          </div>
        </div>
      )}

      <h2 className="text-lg font-semibold mb-3">Recent Rewrites</h2>
      {data.recentRewrites.length === 0 ? (
        <EmptyState
          icon={PenLine}
          title="No rewrites yet"
          description="Rewrites will appear here as users submit text."
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="text-left p-3 font-medium text-slate-600">Original</th>
                  <th className="text-left p-3 font-medium text-slate-600">Rewritten</th>
                  <th className="text-left p-3 font-medium text-slate-600 w-40">Date</th>
                </tr>
              </thead>
              <tbody>
                {data.recentRewrites.map((r) => (
                  <React.Fragment key={r.id}>
                    <tr
                      className="border-b last:border-0 cursor-pointer hover:bg-slate-50/80 transition-colors"
                      onClick={() => setExpandedRow(expandedRow === r.id ? null : r.id)}
                    >
                      <td className="p-3 max-w-xs truncate text-slate-700">
                        {r.original_text.slice(0, 100)}
                        {r.original_text.length > 100 ? "..." : ""}
                      </td>
                      <td className="p-3 max-w-xs truncate text-slate-700">
                        {r.rewritten_text.slice(0, 100)}
                        {r.rewritten_text.length > 100 ? "..." : ""}
                      </td>
                      <td className="p-3 text-slate-500">
                        {new Date(r.created_at).toLocaleString()}
                      </td>
                    </tr>
                    {expandedRow === r.id && (
                      <tr key={`${r.id}-detail`} className="border-b">
                        <td colSpan={3} className="p-4 bg-slate-50 animate-fade-in">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                            <div>
                              <p className="font-semibold text-slate-500 mb-1">Full Original</p>
                              <p className="text-sm whitespace-pre-wrap bg-white p-3 rounded-lg border border-slate-200">
                                {r.original_text}
                              </p>
                            </div>
                            <div>
                              <p className="font-semibold text-slate-500 mb-1">Full Rewritten</p>
                              <p className="text-sm whitespace-pre-wrap bg-white p-3 rounded-lg border border-slate-200">
                                {r.rewritten_text}
                              </p>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
