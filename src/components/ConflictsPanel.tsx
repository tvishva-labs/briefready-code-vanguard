import { useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  GitBranch,
  History,
  Sparkles,
} from "lucide-react";
import { getChecklistLabel } from "../data/checklist.ts";
import type { IssueResolution, ProjectCategory, ProjectIssue } from "../types.ts";

interface ConflictsPanelProps {
  issues: ProjectIssue[];
  category?: ProjectCategory;
  conflictCheckNotice?: string;
  onResolveIssue: (
    issueId: string,
    action: IssueResolution["choice"],
    customValue?: string,
  ) => void;
}

const TYPE_LABEL: Record<ProjectIssue["type"], string> = {
  contradiction: "Conflict",
  tension: "Tension",
  dependency: "Dependency",
  changed_decision: "Changed decision",
};

const RELATION_LABEL: Record<string, string> = {
  requires: "Requires",
  depends_on: "Depends on",
  blocks: "Blocks launch",
  optional_prerequisite: "Prerequisite",
  conflicts_with: "Conflicts with",
};

export function ConflictsPanel({
  issues,
  category = "website",
  conflictCheckNotice,
  onResolveIssue,
}: ConflictsPanelProps) {
  const [customDrafts, setCustomDrafts] = useState<Record<string, string>>({});
  const [editingCustomId, setEditingCustomId] = useState<string | null>(null);
  const [showResolved, setShowResolved] = useState(false);

  if (issues.length === 0 && !conflictCheckNotice) return null;

  const openIssues = issues.filter((i) => i.status === "open");
  const resolvedIssues = issues.filter((i) => i.status === "resolved");
  const displayed = showResolved ? issues : openIssues;

  return (
    <section
      aria-label="Conflicts and dependencies"
      className="glass-panel rounded-2xl p-5 space-y-4 animate-card-in"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="section-tag mb-1.5">Consistency &amp; Dependencies</span>
          <h2 className="text-base font-semibold text-white flex items-center gap-2">
            <AlertOctagon className="h-4 w-4 text-[#FBBF24]" aria-hidden="true" />
            Conflicts &amp; Dependencies
            <span className="text-xs font-normal text-[#94A8CE] tabular-nums">
              ({openIssues.length} open{resolvedIssues.length > 0 ? ` · ${resolvedIssues.length} resolved` : ""})
            </span>
          </h2>
          <p className="text-xs text-[#94A8CE] mt-0.5">
            Direct contradictions cannot be confirmed until resolved by a human reviewer.
          </p>
        </div>

        {resolvedIssues.length > 0 && (
          <button
            type="button"
            onClick={() => setShowResolved((v) => !v)}
            className="cta-ghost rounded-full px-3.5 py-1.5 text-xs font-medium cursor-pointer"
          >
            {showResolved ? "Hide resolved" : `Show resolved (${resolvedIssues.length})`}
          </button>
        )}
      </div>

      {conflictCheckNotice && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border border-[#FBBF24]/40 bg-[#181408]/60 px-4 py-2.5 text-xs text-[#FDE68A]"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-[#FBBF24]" aria-hidden="true" />
          <span>{conflictCheckNotice}</span>
        </div>
      )}

      {issues.length === 0 ? null : displayed.length === 0 ? (
        <div className="flex items-center gap-2 rounded-xl border border-[#4ADE80]/30 bg-[#4ADE80]/10 px-4 py-3 text-xs text-[#BBF7D0]">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          All detected conflicts and dependencies have been reviewed.
        </div>
      ) : (
        <ul className="space-y-3">
          {displayed.map((issue) => {
            const isResolved = issue.status === "resolved";
            const isConflict = issue.type === "contradiction";
            const isChanged = issue.type === "changed_decision";
            const isDep = issue.type === "dependency";
            const isEditingCustom = editingCustomId === issue.id;

            const borderClass = isResolved
              ? "border-[#4ADE80]/30 bg-[#061518]/60"
              : isConflict
                ? "border-[#F43F5E]/45 bg-[#1B0917]/55"
                : isChanged || issue.type === "tension"
                  ? "border-[#FBBF24]/40 bg-[#181408]/55"
                  : "border-[#38BDF8]/35 bg-[#071529]/55";

            const badgeClass = isResolved
              ? "bg-[#4ADE80]/15 border-[#4ADE80]/40 text-[#86EFAC]"
              : isConflict
                ? "bg-[#F43F5E]/15 border-[#F43F5E]/40 text-[#FDA4AF]"
                : isChanged || issue.type === "tension"
                  ? "bg-[#FBBF24]/15 border-[#FBBF24]/40 text-[#FDE68A]"
                  : "bg-[#38BDF8]/15 border-[#38BDF8]/40 text-[#BAE6FD]";

            return (
              <li
                key={issue.id}
                className={`rounded-xl border p-4 space-y-3 transition-colors ${borderClass}`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badgeClass}`}
                  >
                    {isResolved ? (
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    ) : isConflict ? (
                      <AlertOctagon className="h-3 w-3" aria-hidden="true" />
                    ) : isDep ? (
                      <GitBranch className="h-3 w-3" aria-hidden="true" />
                    ) : isChanged ? (
                      <History className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                    )}
                    {isResolved ? "Resolved" : TYPE_LABEL[issue.type]}
                  </span>

                  {issue.relationType && !isResolved && (
                    <span className="text-[11px] font-medium text-[#94A8CE]">
                      {RELATION_LABEL[issue.relationType] ?? issue.relationType}
                    </span>
                  )}

                  {issue.origin === "ai_suggested" && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#873BFF]/45 bg-[#873BFF]/15 px-2.5 py-0.5 text-[10px] font-semibold text-[#D8B4FE]">
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                      AI-suggested &ndash; Review required
                    </span>
                  )}

                  <span className="text-[11px] font-medium text-[#94A8CE] ml-auto">
                    {issue.involvedDecisionIds.map((id) => getChecklistLabel(id, category)).join(", ")}
                  </span>
                </div>

                <p className="text-sm font-medium text-white leading-snug">
                  {issue.plainLanguageExplanation}
                </p>

                {issue.evidenceQuotes.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {issue.evidenceQuotes.map((ev, idx) => (
                      <blockquote
                        key={`${issue.id}-q-${idx}`}
                        className="rounded-lg border border-white/10 bg-[#050C1E]/80 px-3 py-2 text-xs text-[#E6EEFF]"
                      >
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#94A8CE] mb-0.5">
                          {ev.sourceLabel} &middot; {getChecklistLabel(ev.decisionId, category)}
                        </span>
                        &ldquo;{ev.quote}&rdquo;
                      </blockquote>
                    ))}
                  </div>
                )}

                <div className="space-y-1 text-xs">
                  <p className="text-[#C2CEE8]">
                    <span className="font-semibold text-white">Why it matters:</span>{" "}
                    {issue.whyItMatters}
                  </p>
                  <p className="text-[#94A8CE]">
                    <span className="font-semibold text-[#5EFCE0]">Ask the client:</span>{" "}
                    {issue.clarificationQuestion}
                  </p>
                </div>

                {isResolved && issue.resolution ? (
                  <p className="text-xs text-[#86EFAC] border-t border-white/10 pt-2">
                    Resolved by reviewer ({issue.resolution.choice.replace(/_/g, " ")})
                    {issue.resolution.resolvedValue ? `: ${issue.resolution.resolvedValue}` : ""}
                  </p>
                ) : (
                  <div className="border-t border-white/10 pt-3 space-y-2.5">
                    {isChanged ? (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => onResolveIssue(issue.id, "approve_change")}
                          className="cta-mint rounded-xl sm:rounded-full px-3.5 py-1.5 text-xs font-medium cursor-pointer whitespace-normal break-words text-left leading-snug max-w-full"
                        >
                          Approve change
                        </button>
                        <button
                          type="button"
                          onClick={() => onResolveIssue(issue.id, "keep_previous")}
                          className="cta-ghost rounded-xl sm:rounded-full px-3.5 py-1.5 text-xs font-medium cursor-pointer whitespace-normal break-words text-left leading-snug max-w-full"
                        >
                          Keep previous
                        </button>
                      </div>
                    ) : isDep ? (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingCustomId(isEditingCustom ? null : issue.id)}
                          className="cta-mint rounded-xl sm:rounded-full px-3.5 py-1.5 text-xs font-medium cursor-pointer whitespace-normal break-words text-left leading-snug max-w-full"
                        >
                          Confirm prerequisite
                        </button>
                        <button
                          type="button"
                          onClick={() => onResolveIssue(issue.id, "mark_not_required")}
                          className="cta-ghost rounded-xl sm:rounded-full px-3.5 py-1.5 text-xs font-medium cursor-pointer whitespace-normal break-words text-left leading-snug max-w-full"
                        >
                          Mark not required
                        </button>
                        <button
                          type="button"
                          onClick={() => onResolveIssue(issue.id, "clarify_with_client")}
                          className="cta-ghost rounded-xl sm:rounded-full px-3.5 py-1.5 text-xs font-medium cursor-pointer whitespace-normal break-words text-left leading-snug max-w-full"
                        >
                          Clarify with client
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {issue.labelA && (
                          <button
                            type="button"
                            onClick={() => onResolveIssue(issue.id, "keep_a")}
                            className="cta-ghost rounded-xl sm:rounded-full px-3.5 py-1.5 text-xs font-medium cursor-pointer hover:border-[#00F5D4]/60 whitespace-normal break-words text-left leading-snug max-w-full"
                          >
                            Keep A: {issue.labelA}
                          </button>
                        )}
                        {issue.labelB && (
                          <button
                            type="button"
                            onClick={() => onResolveIssue(issue.id, "keep_b")}
                            className="cta-ghost rounded-xl sm:rounded-full px-3.5 py-1.5 text-xs font-medium cursor-pointer hover:border-[#00F5D4]/60 whitespace-normal break-words text-left leading-snug max-w-full"
                          >
                            Keep B: {issue.labelB}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setEditingCustomId(isEditingCustom ? null : issue.id)}
                          className="cta-ghost rounded-xl sm:rounded-full px-3.5 py-1.5 text-xs font-medium cursor-pointer whitespace-normal break-words text-left leading-snug max-w-full"
                        >
                          Enter another value
                        </button>
                        <button
                          type="button"
                          onClick={() => onResolveIssue(issue.id, "dismiss")}
                          className="rounded-xl sm:rounded-full border border-white/15 px-3.5 py-1.5 text-xs text-[#94A8CE] hover:text-white cursor-pointer whitespace-normal break-words text-left leading-snug max-w-full"
                        >
                          Dismiss
                        </button>
                      </div>
                    )}

                    {isEditingCustom && (
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={customDrafts[issue.id] ?? ""}
                          onChange={(e) =>
                            setCustomDrafts((prev) => ({ ...prev, [issue.id]: e.target.value }))
                          }
                          placeholder={
                            isDep
                              ? "Enter confirmed prerequisite detail..."
                              : "Enter the approved resolution..."
                          }
                          className="flex-1 rounded-full border border-white/20 bg-[#050C1E] px-4 py-1.5 text-xs text-white placeholder:text-[#6B7DA3] focus:border-[#00F5D4]/70 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const val = (customDrafts[issue.id] ?? "").trim();
                            if (!val) return;
                            onResolveIssue(
                              issue.id,
                              isDep ? "confirm_prerequisite" : "custom",
                              val,
                            );
                            setEditingCustomId(null);
                          }}
                          className="cta-mint rounded-full px-4 py-1.5 text-xs font-medium cursor-pointer"
                        >
                          Save resolution
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
