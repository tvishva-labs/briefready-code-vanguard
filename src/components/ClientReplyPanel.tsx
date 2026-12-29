import { useEffect, useState } from "react";
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Clock,
  Loader2,
  MessageSquare,
  MessageSquarePlus,
  Minus,
  RefreshCw,
} from "lucide-react";
import { DEFAULT_CLIENT_REPLY_EXAMPLE } from "../data/samples.ts";
import type { ReplyComparisonSummary } from "../services/replyComparison.ts";
import type { Point, ProjectIssue, ReplyRecord, WhatChangedRow } from "../types.ts";
import { buildQuoteSegments } from "../utils/quoteSegments.ts";

interface ClientReplyPanelProps {
  replies: ReplyRecord[];
  points?: Point[];
  selectedPointId?: string | null;
  pulseKey?: number;
  onSelectPoint?: (pointId: string) => void;
  latestChanges: WhatChangedRow[];
  replyComparison?: ReplyComparisonSummary | null;
  issues?: ProjectIssue[];
  isUpdating: boolean;
  errorMessage?: string;
  onSubmitReply: (replyText: string) => Promise<boolean>;
}

function formatDelta(delta: number): string {
  if (delta > 0) return `+${delta}`;
  return String(delta);
}

export function ClientReplyPanel({
  replies,
  points = [],
  selectedPointId = null,
  pulseKey = 0,
  onSelectPoint,
  latestChanges,
  replyComparison,
  issues = [],
  isUpdating,
  errorMessage,
  onSubmitReply,
}: ClientReplyPanelProps) {
  const [replyText, setReplyText] = useState("");
  const [localSubmitting, setLocalSubmitting] = useState(false);
  const [showComposer, setShowComposer] = useState(false);
  const maxChars = 3000;
  const hasAppliedReplies = replies.length > 0;
  const isComposerVisible = !hasAppliedReplies || showComposer;

  useEffect(() => {
    setShowComposer(false);
  }, [replies.length]);

  const handleSubmit = async () => {
    const clean = replyText.trim();
    if (!clean || isUpdating || localSubmitting) return;
    setLocalSubmitting(true);
    try {
      const ok = await onSubmitReply(clean);
      if (ok) {
        setReplyText("");
        setShowComposer(false);
      }
    } finally {
      setLocalSubmitting(false);
    }
  };

  return (
    <section
      aria-label="Client clarification reply loop"
      className="glass-panel rounded-2xl p-5 space-y-4 animate-card-in"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <span className="section-tag mb-1.5">Clarification Loop</span>
          <h2 className="text-base font-semibold text-white flex items-center gap-2">
            <MessageSquarePlus className="h-4 w-4 text-[#38F2CF]" aria-hidden="true" />
            Client reply
          </h2>
          <p className="text-xs text-[#94A8CE] mt-0.5">
            Paste the client&apos;s answer to update verified decisions, readiness score, brief, and remaining questions.
          </p>
        </div>
        {isComposerVisible && (
          <button
            type="button"
            onClick={() => setReplyText(DEFAULT_CLIENT_REPLY_EXAMPLE)}
            className="text-xs font-medium text-[#5EFCE0] hover:underline cursor-pointer"
          >
            Insert sample reply
          </button>
        )}
      </div>

      {replies.length > 0 && (
        <div className="space-y-3" aria-label="Applied client replies">
          {replies.map((reply, rIdx) => {
            const replyPoints = points.filter((p) => p.sourceId === reply.id);
            const replySegments = buildQuoteSegments(reply.text, replyPoints, []);
            const titleBase = reply.label || `Client reply ${rIdx + 1}`;
            return (
              <div
                key={reply.id}
                className="rounded-xl border border-white/12 bg-[#070E20]/85 p-4 animate-card-in"
              >
                <h3 className="text-sm font-semibold text-white flex items-center gap-2 mb-3">
                  <MessageSquare className="h-4 w-4 text-[#38F2CF]" aria-hidden="true" />
                  <span>{titleBase} (applied)</span>
                </h3>
                <div className="rounded-xl bg-[#070E20] border border-white/10 p-3.5 text-sm leading-6 text-[#E2ECFF] whitespace-pre-wrap break-words font-light">
                  {replySegments.map((seg, idx) => {
                    if (!seg.point) return <span key={`${seg.start}-${idx}`}>{seg.text}</span>;
                    const pt = seg.point;
                    const isSelected = selectedPointId === pt.id;
                    const isConfirmed = pt.kind !== "unclear";
                    return onSelectPoint ? (
                      <mark
                        key={`${seg.start}-${idx}-${isSelected ? pulseKey : 0}`}
                        role="button"
                        tabIndex={0}
                        onClick={() => onSelectPoint(pt.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            onSelectPoint(pt.id);
                          }
                        }}
                        aria-label={`${isConfirmed ? "Confirmed" : "Unclear"} quote: ${seg.text}. Click to inspect item.`}
                        className={`cursor-pointer rounded px-1 py-0.5 text-white ${
                          isConfirmed ? "bg-[#22C55E]/30" : "bg-[#F59E0B]/30"
                        } ${isSelected ? "ring-2 ring-[#38F2CF] animate-quote-pulse" : ""}`}
                      >
                        {seg.text}
                      </mark>
                    ) : (
                      <mark
                        key={`${seg.start}-${idx}`}
                        className={`rounded px-1 py-0.5 text-white ${
                          isConfirmed ? "bg-[#22C55E]/30" : "bg-[#F59E0B]/30"
                        }`}
                      >
                        {seg.text}
                      </mark>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!isComposerVisible ? (
        <div>
          <button
            type="button"
            onClick={() => setShowComposer(true)}
            className="cta-ghost rounded-full px-4 py-2 text-xs font-medium text-[#5EFCE0] hover:border-[#00F5D4]/75 cursor-pointer"
          >
            + Add another reply
          </button>
        </div>
      ) : (
        <div>
          <label htmlFor="client-reply-textarea" className="sr-only">
            Paste the client&apos;s reply
          </label>
          <textarea
            id="client-reply-textarea"
            value={replyText}
            onChange={(e) => setReplyText(e.target.value.slice(0, maxChars))}
            placeholder="Paste the client's reply..."
            rows={4}
            className="w-full rounded-xl border border-white/15 bg-[#060C1C] p-3.5 text-sm font-light text-white placeholder:text-[#6B7DA3] focus:border-[#38F2CF]"
          />
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-[#94A8CE] tabular-nums">
              {replyText.length} / {maxChars} characters &middot; Reply {replies.length + 1}
            </span>
            <div className="flex items-center gap-2">
              {hasAppliedReplies && (
                <button
                  type="button"
                  onClick={() => {
                    setShowComposer(false);
                    setReplyText("");
                  }}
                  disabled={isUpdating}
                  className="cta-ghost rounded-full px-3.5 py-2 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                >
                  Cancel
                </button>
              )}
              <button
                type="button"
                onClick={handleSubmit}
                disabled={!replyText.trim() || isUpdating}
                aria-label="Update brief and statuses from client reply"
                className="cta-mint inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
              >
                {isUpdating ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    Updating...
                  </>
                ) : (
                  <>
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Update from reply
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-[#F43F5E]/40 bg-[#F43F5E]/14 px-3.5 py-2.5 text-xs text-[#FECDD3]"
        >
          {errorMessage}
        </div>
      )}

      {!errorMessage && replyComparison && (
        <div
          aria-label={`Before vs after client reply ${replyComparison.replyNumber}`}
          className="rounded-xl border border-white/12 bg-[#070E20]/85 p-3.5 sm:p-4 space-y-3 animate-card-in"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">
              Before vs After (Reply {replyComparison.replyNumber})
            </h3>
            {replyComparison.hasRegression && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#F43F5E]/40 bg-[#F43F5E]/15 px-2.5 py-0.5 text-[11px] font-medium text-[#FDA4AF]">
                Includes drop
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              {
                label: "Readiness",
                metric: replyComparison.readiness,
                suffix: "",
                higherIsBetter: true,
              },
              {
                label: "Unresolved conflicts",
                metric: replyComparison.unresolvedConflicts,
                suffix: "",
                higherIsBetter: false,
              },
              {
                label: "Missing items",
                metric: replyComparison.missingItems,
                suffix: "",
                higherIsBetter: false,
              },
              {
                label: "Confirmed items",
                metric: replyComparison.confirmedItems,
                suffix: "",
                higherIsBetter: true,
              },
            ].map(({ label, metric, higherIsBetter }) => {
              const improved = higherIsBetter ? metric.delta > 0 : metric.delta < 0;
              const regressed = higherIsBetter ? metric.delta < 0 : metric.delta > 0;
              const deltaColor = improved
                ? "text-[#4ADE80]"
                : regressed
                  ? "text-[#FDA4AF]"
                  : "text-[#94A8CE]";
              return (
                <div
                  key={label}
                  className="rounded-lg border border-white/10 bg-[#050B1A]/90 px-2.5 py-2"
                >
                  <p className="text-[11px] text-[#94A8CE] leading-tight">{label}</p>
                  <div className="mt-1 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 tabular-nums">
                    <span className="text-xs text-[#7F91B5]">{metric.before}</span>
                    <ArrowRight className="h-3 w-3 text-[#64748B] shrink-0 self-center" aria-hidden="true" />
                    <span className="text-sm font-semibold text-white">{metric.after}</span>
                    <span className={`inline-flex items-center text-[11px] font-medium ${deltaColor}`}>
                      {metric.delta > 0 ? (
                        <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                      ) : metric.delta < 0 ? (
                        <ArrowDownRight className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <Minus className="h-3 w-3" aria-hidden="true" />
                      )}
                      {formatDelta(metric.delta)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {(() => {
            const liveOpenChangedIds = new Set(
              issues
                .filter((i) => i.status === "open" && i.type === "changed_decision")
                .map((i) => i.id),
            );
            const items = replyComparison.items;
            const pendingCount = items.filter((item) => {
              if (item.kind !== "pending_approval") return false;
              return item.issueId ? liveOpenChangedIds.has(item.issueId) : true;
            }).length;

            if (items.length === 0 && pendingCount === 0) {
              return (
                <p className="text-xs text-[#94A8CE]">
                  No confirmed items, conflicts, or pending decisions changed from this reply.
                </p>
              );
            }

            return (
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] font-medium text-[#C2CEE8]">Changes in this reply</p>
                  {pendingCount > 0 && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#FDE68A]">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      {pendingCount} pending approval
                    </span>
                  )}
                </div>
                <ul className="divide-y divide-white/8 rounded-lg border border-white/10 bg-[#050B1A]/75">
                  {items.map((item) => {
                    const isStillPending =
                      item.kind === "pending_approval" &&
                      (item.issueId ? liveOpenChangedIds.has(item.issueId) : true);
                    const valueColor =
                      isStillPending
                        ? "text-[#FDE68A]"
                        : item.direction === "regressed"
                          ? "text-[#FDA4AF]"
                          : item.direction === "improved"
                            ? "text-[#4ADE80]"
                            : "text-[#C2CEE8]";
                    return (
                      <li key={item.id} className="px-3 py-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="font-medium text-white">{item.label}</span>
                          {isStillPending ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-[#FBBF24]/40 bg-[#FBBF24]/15 px-2 py-0.5 text-[10px] font-semibold text-[#FDE68A]">
                              <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                              Pending approval
                            </span>
                          ) : item.direction === "regressed" ? (
                            <span className="rounded-full border border-[#F43F5E]/40 bg-[#F43F5E]/15 px-2 py-0.5 text-[10px] font-semibold text-[#FDA4AF]">
                              Dropped
                            </span>
                          ) : item.direction === "improved" ? (
                            <span className="rounded-full border border-[#4ADE80]/40 bg-[#4ADE80]/15 px-2 py-0.5 text-[10px] font-semibold text-[#86EFAC]">
                              Improved
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                          <span className="text-[#7F91B5]">{item.previousStatus}</span>
                          <ArrowRight className="h-3 w-3 text-[#64748B] shrink-0" aria-hidden="true" />
                          <span className={`font-medium ${valueColor}`}>{item.updatedStatus}</span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })()}
        </div>
      )}

      {latestChanges.length > 0 && (
        <div className="pt-2 space-y-2 animate-card-in">
          <h3 className="text-sm font-semibold text-white">
            What changed (Client reply {replies.length})
          </h3>
          <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#070E20]/80">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/10 text-[#94A8CE]">
                <tr>
                  <th className="px-3.5 py-2.5 font-medium">Decision</th>
                  <th className="px-3.5 py-2.5 font-medium">Updated status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8">
                {latestChanges.map((row, idx) => (
                  <tr
                    key={`${row.decision}-${idx}`}
                    className={row.changed ? "animate-row-flash bg-[#38F2CF]/12" : ""}
                  >
                    <td className="px-3.5 py-2.5 font-medium text-white">
                      {row.decision}
                    </td>
                    <td className="px-3.5 py-2.5 text-[#C2CEE8]">
                      {row.changed ? (
                        <span className="inline-flex flex-wrap items-center gap-1.5">
                          <span className="text-[#7F91B5] line-through">
                            {row.previousStatus}
                          </span>
                          <ArrowRight className="h-3 w-3 text-[#38F2CF] shrink-0" aria-hidden="true" />
                          <span className="font-semibold text-[#4ADE80]">
                            {row.updatedStatus}
                          </span>
                        </span>
                      ) : (
                        <span className="text-[#94A8CE]">{row.updatedStatus}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
