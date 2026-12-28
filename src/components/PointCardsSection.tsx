import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  Edit3,
  HelpCircle,
  Info,
  MessageSquare,
  RotateCcw,
  X,
} from "lucide-react";
import {
  isChecklistPlaceholderValue,
  isUnclearPointResolved,
} from "../services/orchestrator.ts";
import { getOpenContradictionChecklistIds } from "../services/conflicts.ts";
import {
  isVagueOnlyQuote,
  type QuoteSource,
  verifyQuoteAcrossSources,
} from "../services/validator.ts";
import type { Decision, Point, ProjectIssue, ReplyRecord, ReviewStatus } from "../types.ts";

const UNMATCHED_QUOTE_MESSAGE =
  "This wording is not in the client's messages, so it can't be confirmed. Use the client's exact words, or paste their reply.";
const VAGUE_QUOTE_MESSAGE =
  "This wording is too vague to confirm. Ask the client for specifics.";

interface PointCardsSectionProps {
  points: Point[];
  decisions: Decision[];
  issues?: ProjectIssue[];
  originalText?: string;
  replies?: ReplyRecord[];
  selectedPointId: string | null;
  onSelectPoint: (pointId: string) => void;
  onUpdatePointReview: (pointId: string, status: ReviewStatus) => void;
  onEditPointText: (pointId: string, newText: string, newReason?: string) => void;
  onResolveUnclear?: (
    pointId: string,
    input: { clarifiedValue: string; evidenceQuote: string; reason?: string; approve: boolean },
  ) => void;
  onJumpToReply?: () => void;
  onUpdateDecisionReview: (checklistId: Decision["checklistId"], status: ReviewStatus) => void;
  onEditDecisionNote: (
    checklistId: Decision["checklistId"],
    newText: string,
    evidenceQuote?: string,
  ) => void;
  onHoverGroup?: (group: "confirmed" | "unclear" | "missing" | null) => void;
  onApproveAllVerified?: (pointIds: string[]) => void;
  onUndoApproveAll?: () => void;
  undoApproveCount?: number;
}

export function PointCardsSection({
  points,
  decisions,
  issues = [],
  originalText = "",
  replies = [],
  selectedPointId,
  onSelectPoint,
  onUpdatePointReview,
  onEditPointText,
  onResolveUnclear,
  onJumpToReply,
  onUpdateDecisionReview,
  onEditDecisionNote,
  onHoverGroup,
  onApproveAllVerified,
  onUndoApproveAll,
  undoApproveCount = 0,
}: PointCardsSectionProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [editEvidenceQuote, setEditEvidenceQuote] = useState("");
  const [editReason, setEditReason] = useState("");
  const [missingEvidenceQuote, setMissingEvidenceQuote] = useState("");
  const [checklistPromptId, setChecklistPromptId] = useState<string | null>(null);
  const [mobileOpenGroups, setMobileOpenGroups] = useState({
    confirmedReqs: false,
    confirmedCtx: false,
    unclear: false,
    missing: false,
  });
  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const toggleMobileGroup = (key: keyof typeof mobileOpenGroups) => {
    setMobileOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const quoteSources = useMemo<QuoteSource[]>(
    () => [
      { sourceId: "request", sourceLabel: "Request", text: originalText },
      ...replies.map((r) => ({ sourceId: r.id, sourceLabel: r.label, text: r.text })),
    ],
    [originalText, replies],
  );

  useEffect(() => {
    if (!selectedPointId) return;
    const pt = points.find((p) => p.id === selectedPointId);
    if (pt) {
      const blocked = Boolean(pt.checklistId && getOpenContradictionChecklistIds(issues).has(pt.checklistId));
      if (pt.kind === "unclear" || !pt.quoteVerified || blocked) {
        setMobileOpenGroups((prev) => (prev.unclear ? prev : { ...prev, unclear: true }));
      } else if (pt.kind === "requirement") {
        setMobileOpenGroups((prev) => (prev.confirmedReqs ? prev : { ...prev, confirmedReqs: true }));
      } else {
        setMobileOpenGroups((prev) => (prev.confirmedCtx ? prev : { ...prev, confirmedCtx: true }));
      }
    }
    const el = cardRefs.current.get(selectedPointId);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [selectedPointId, points, issues]);

  const blockedIds = useMemo(() => getOpenContradictionChecklistIds(issues), [issues]);
  const isBlockedByConflict = (p: Point) =>
    Boolean(p.checklistId && blockedIds.has(p.checklistId));

  const confirmedReqs = points.filter(
    (p) => p.kind === "requirement" && p.quoteVerified && !isBlockedByConflict(p),
  );
  const confirmedCtx = points.filter(
    (p) => p.kind === "context_fact" && p.quoteVerified && !isBlockedByConflict(p),
  );
  const eligibleApproveAllIds = [...confirmedReqs, ...confirmedCtx]
    .filter((p) => p.reviewStatus === "pending")
    .map((p) => p.id);
  const unclearPoints = points.filter(
    (p) => p.kind === "unclear" || !p.quoteVerified || isBlockedByConflict(p),
  );
  const openUnclearPoints = unclearPoints.filter(
    (p) => isBlockedByConflict(p) || !isUnclearPointResolved(p, decisions).resolved,
  );
  const resolvedUnclearPoints = unclearPoints.filter(
    (p) => !isBlockedByConflict(p) && isUnclearPointResolved(p, decisions).resolved,
  );
  const missingDecisions = decisions.filter((d) => d.state === "missing");
  const approvedChecklistDecisions = decisions.filter(
    (d) =>
      (d.state === "confirmed" || d.state === "not_required") &&
      d.reviewStatus === "approved" &&
      (d.sourceLabel === "Checklist (approved)" || d.evidencePointIds.length === 0),
  );

  const reviewedPoints = points.filter(
    (p) => p.reviewStatus === "approved" || p.reviewStatus === "rejected",
  ).length;
  const reviewedMissing = missingDecisions.filter(
    (d) => d.reviewStatus === "approved" || d.reviewStatus === "rejected",
  ).length;
  const totalReviewable = points.length + missingDecisions.length + approvedChecklistDecisions.length;
  const totalReviewed = reviewedPoints + reviewedMissing + approvedChecklistDecisions.length;

  const startEditPoint = (pt: Point) => {
    setEditingId(pt.id);
    // L2: Do not pre-fill "Clarified value" on Unclear cards with a sentence.
    setEditValue(pt.kind === "unclear" || !pt.quoteVerified ? "" : pt.text);
    setEditEvidenceQuote(pt.draftEvidenceQuote ?? pt.quote ?? "");
    setEditReason(pt.reason || "");
  };

  const saveEditPoint = (pt: Point) => {
    if (pt.kind === "unclear" && onResolveUnclear) {
      onResolveUnclear(pt.id, {
        clarifiedValue: editValue.trim(),
        evidenceQuote: editEvidenceQuote.trim(),
        reason: editReason.trim(),
        approve: false,
      });
      setEditingId(null);
      return;
    }
    if (editValue.trim()) {
      onEditPointText(pt.id, editValue.trim(), pt.kind === "unclear" ? editReason.trim() : undefined);
    }
    setEditingId(null);
  };

  const saveAndApproveUnclear = (pt: Point) => {
    if (!onResolveUnclear) return;
    onResolveUnclear(pt.id, {
      clarifiedValue: editValue.trim(),
      evidenceQuote: editEvidenceQuote.trim(),
      reason: editReason.trim(),
      approve: true,
    });
    setEditingId(null);
  };

  const renderPointCard = (
    pt: Point,
    badgeKind: "requirement" | "context_fact" | "unclear",
    animIdx: number,
  ) => {
    const isSelected = selectedPointId === pt.id;
    const isEditing = editingId === pt.id;
    const isRejected = pt.reviewStatus === "rejected";
    const isApproved = pt.reviewStatus === "approved";

    const cardSurface = badgeKind === "unclear" ? "card-unclear" : "card-confirmed";

    const badgeStyles =
      badgeKind === "unclear"
        ? "bg-[#F59E0B]/20 text-[#FDE68A] border-[#FBBF24]/50"
        : "bg-[#22C55E]/20 text-[#86EFAC] border-[#4ADE80]/50";

    const BadgeIcon =
      badgeKind === "unclear"
        ? HelpCircle
        : badgeKind === "context_fact"
          ? Info
          : CheckCircle2;

    const badgeLabel =
      badgeKind === "unclear"
        ? "Unclear"
        : badgeKind === "context_fact"
          ? "Confirmed context"
          : "Confirmed requirement";

    const resolvedInfo =
      badgeKind === "unclear" ? isUnclearPointResolved(pt, decisions) : { resolved: false };

    return (
      <div
        key={pt.id}
        ref={(el) => {
          if (el) cardRefs.current.set(pt.id, el);
          else cardRefs.current.delete(pt.id);
        }}
        onClick={() => pt.quoteVerified && onSelectPoint(pt.id)}
        style={{ animationDelay: `${Math.min(animIdx * 65, 420)}ms` }}
        className={`${cardSurface} rounded-2xl p-4 animate-card-in ${
          isSelected
            ? "ring-2 ring-[#00F5D4] shadow-[0_0_28px_rgba(0,245,212,0.3)]"
            : ""
        } ${isRejected ? "opacity-50" : ""} ${pt.quoteVerified ? "cursor-pointer" : ""}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badgeStyles}`}
            >
              <BadgeIcon
                className={`h-3.5 w-3.5 shrink-0 ${
                  badgeKind === "unclear" && !resolvedInfo.resolved ? "animate-live-pulse" : ""
                }`}
                aria-hidden="true"
              />
              {badgeLabel}
            </span>
            <span className="inline-flex items-center rounded-full bg-white/8 border border-white/12 px-2.5 py-0.5 text-[11px] font-medium text-[#CBD5E1]">
              {pt.sourceLabel}
            </span>
            {pt.needsHumanReview && !resolvedInfo.resolved && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#F43F5E]/20 border border-[#F43F5E]/45 px-2.5 py-0.5 text-[11px] font-medium text-[#FDA4AF]">
                <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                Needs human review
              </span>
            )}
          </div>
          {isApproved && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#4ADE80]">
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              {badgeKind === "unclear" ? "Reviewed" : "Approved"}
            </span>
          )}
          {isRejected && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#FDA4AF]">
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Rejected
            </span>
          )}
        </div>

        {isEditing ? (
          <div className="space-y-2.5 my-2" onClick={(e) => e.stopPropagation()}>
            {badgeKind === "unclear" && (
              <div className="rounded-lg border border-white/10 bg-[#040A1A]/75 px-3 py-2 text-xs text-[#CBD5E1] space-y-1">
                <p>
                  <span className="font-semibold text-[#FDE68A]">Original wording:</span>{" "}
                  {pt.originalText ?? pt.text}
                </p>
                {(pt.originalQuote ?? pt.quote) && (
                  <p>
                    <span className="font-semibold text-[#CBD5E1]">Original quote:</span>{" "}
                    <span className="italic">&ldquo;{pt.originalQuote ?? pt.quote}&rdquo;</span>
                  </p>
                )}
              </div>
            )}

            <div>
              <label
                className="block text-[11px] font-medium text-[#CBD5E1] mb-1"
                htmlFor={`edit-pt-${pt.id}`}
              >
                {badgeKind === "unclear" ? "Clarified value" : "Edit item text"}
              </label>
              <input
                id={`edit-pt-${pt.id}`}
                type="text"
                value={editValue}
                onChange={(e) => setEditValue(e.target.value)}
                placeholder={
                  badgeKind === "unclear"
                    ? "Short value, e.g. About 3000 rupees"
                    : "Enter updated text"
                }
                className="w-full rounded-lg border border-[#00F5D4]/60 bg-[#040A1A] px-3 py-1.5 text-sm text-white"
              />
            </div>

            {badgeKind === "unclear" && (() => {
              const liveMatch = editEvidenceQuote.trim()
                ? verifyQuoteAcrossSources(editEvidenceQuote.trim(), quoteSources)
                : null;
              const quoteIsValid = Boolean(liveMatch);

              return (
                <>
                  <div>
                    <label
                      className="block text-[11px] font-medium text-[#CBD5E1] mb-1"
                      htmlFor={`edit-quote-${pt.id}`}
                    >
                      Client&apos;s exact words (copy from their message or reply)
                    </label>
                    <textarea
                      id={`edit-quote-${pt.id}`}
                      rows={2}
                      value={editEvidenceQuote}
                      onChange={(e) => setEditEvidenceQuote(e.target.value)}
                      placeholder="Paste exact wording from the request or client reply"
                      className="w-full rounded-lg border border-white/20 bg-[#040A1A] px-3 py-1.5 text-xs text-[#E2ECFF]"
                    />
                    <p className="mt-1 text-[11px] text-[#94A8CE]">
                      No message about this yet? Click Add client reply and paste what the client said.
                    </p>
                    {!quoteIsValid ? (
                      <div className="mt-1.5 space-y-2">
                        <p className="text-[11px] text-[#FDA4AF]">{UNMATCHED_QUOTE_MESSAGE}</p>
                        <div className="flex flex-wrap items-center gap-2">
                          {(pt.originalQuote ?? pt.quote) && (
                            <button
                              type="button"
                              onClick={() => setEditEvidenceQuote(pt.originalQuote ?? pt.quote ?? "")}
                              className="inline-flex items-center gap-1 rounded-full border border-white/20 px-2.5 py-0.5 text-[11px] font-medium text-[#E2ECFF] hover:border-[#00F5D4] hover:text-[#00F5D4] cursor-pointer"
                            >
                              Use original quote
                            </button>
                          )}
                          {onJumpToReply && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(null);
                                onJumpToReply();
                              }}
                              className="inline-flex items-center gap-1 rounded-full border border-[#38F2CF]/35 px-2.5 py-0.5 text-[11px] font-medium text-[#38F2CF] hover:bg-[#38F2CF]/10 cursor-pointer"
                            >
                              <MessageSquare className="h-3 w-3" aria-hidden="true" />
                              Add client reply
                            </button>
                          )}
                        </div>
                      </div>
                    ) : (
                      <p className="mt-1 text-[11px] text-[#94A8CE]">
                        Exact match in {liveMatch!.sourceLabel}. Marking reviewed keeps this card Unclear and out of the brief until a client reply clarifies it.
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="sr-only" htmlFor={`edit-reason-${pt.id}`}>
                      Edit vagueness reason
                    </label>
                    <input
                      id={`edit-reason-${pt.id}`}
                      type="text"
                      placeholder="Why it is vague (optional)"
                      value={editReason}
                      onChange={(e) => setEditReason(e.target.value)}
                      className="w-full rounded-lg border border-white/15 bg-[#040A1A] px-3 py-1.5 text-xs text-[#E2ECFF]"
                    />
                  </div>
                </>
              );
            })()}

            <div className="flex flex-wrap items-center gap-2">
              {badgeKind === "unclear" && onResolveUnclear ? (
                <>
                  <button
                    type="button"
                    disabled={
                      !editEvidenceQuote.trim() ||
                      !verifyQuoteAcrossSources(editEvidenceQuote.trim(), quoteSources)
                    }
                    onClick={() => saveAndApproveUnclear(pt)}
                    className="cta-cyan-solid rounded-full px-3.5 py-1 text-xs cursor-pointer disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    Save &amp; approve
                  </button>
                  <button
                    type="button"
                    onClick={() => saveEditPoint(pt)}
                    className="cta-ghost rounded-full px-3.5 py-1 text-xs font-medium cursor-pointer"
                  >
                    Save draft
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => saveEditPoint(pt)}
                  className="cta-cyan-solid rounded-full px-3.5 py-1 text-xs cursor-pointer"
                >
                  Save edit
                </button>
              )}
              <button
                type="button"
                onClick={() => setEditingId(null)}
                className="cta-ghost rounded-full px-3.5 py-1 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              {badgeKind === "unclear" && onJumpToReply && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    onJumpToReply();
                  }}
                  className="inline-flex items-center gap-1 rounded-full border border-[#38F2CF]/35 px-3 py-1 text-xs font-medium text-[#38F2CF] hover:bg-[#38F2CF]/10 cursor-pointer"
                >
                  <MessageSquare className="h-3 w-3" aria-hidden="true" />
                  Add client reply
                </button>
              )}
            </div>
            {badgeKind === "unclear" &&
              onResolveUnclear &&
              (!editEvidenceQuote.trim() ||
                !verifyQuoteAcrossSources(editEvidenceQuote.trim(), quoteSources)) && (
                <p className="text-[11px] text-[#FDA4AF]">
                  Save &amp; approve is disabled: these words are not in any client message.
                </p>
              )}
          </div>
        ) : (
          <>
            {badgeKind === "unclear" && pt.originalText && pt.originalText !== pt.text ? (
              <p className={`text-sm font-medium text-white ${isRejected ? "line-through" : ""}`}>
                {pt.originalText}
              </p>
            ) : (
              <p className={`text-sm font-medium text-white ${isRejected ? "line-through" : ""}`}>
                {pt.text}
              </p>
            )}

            {badgeKind === "unclear" && resolvedInfo.resolved && (
              <p className="mt-1.5 text-xs font-medium text-[#4ADE80]">
                Clarified by: {resolvedInfo.value} ({resolvedInfo.source})
              </p>
            )}

            {badgeKind === "unclear" && pt.userNote && (
              <p className="mt-1.5 text-xs text-[#E2ECFF]">
                <span className="font-semibold text-[#94A8CE]">
                  Your note (not verified, not added to the brief):
                </span>{" "}
                {pt.userNote}
              </p>
            )}

            {badgeKind !== "unclear" && pt.clarifiedByUser && pt.originalText && (
              <p className="mt-1 text-xs text-[#CBD5E1]">
                <span className="font-semibold text-[#94A8CE]">Original wording:</span>{" "}
                {pt.originalText}
              </p>
            )}

            {(pt.originalQuote ?? pt.quote) && badgeKind === "unclear" && (
              <p className="mt-1.5 text-xs text-[#D6E0F5] leading-relaxed">
                <span className="italic">&ldquo;{pt.originalQuote ?? pt.quote}&rdquo;</span>
                {pt.quoteVerified ? (
                  <span className="ml-2 text-[11px] font-semibold text-[#4ADE80]">
                    (exact match)
                  </span>
                ) : (
                  <span className="ml-2 text-[11px] font-semibold text-[#FDA4AF]">
                    (unverified quote)
                  </span>
                )}
              </p>
            )}

            {badgeKind === "unclear" &&
              pt.draftEvidenceQuote &&
              pt.draftEvidenceQuote !== (pt.originalQuote ?? pt.quote) && (
                <p className="mt-1 text-xs text-[#CBD5E1] leading-relaxed">
                  <span className="font-semibold text-[#94A8CE]">Draft evidence:</span>{" "}
                  <span className="italic">&ldquo;{pt.draftEvidenceQuote}&rdquo;</span>
                </p>
              )}

            {badgeKind !== "unclear" && pt.quote && (
              <p className="mt-1.5 text-xs text-[#D6E0F5] leading-relaxed">
                <span className="italic">&ldquo;{pt.quote}&rdquo;</span>
                {pt.quoteVerified ? (
                  <span className="ml-2 text-[11px] font-semibold text-[#4ADE80]">
                    (exact match)
                  </span>
                ) : (
                  <span className="ml-2 text-[11px] font-semibold text-[#FDA4AF]">
                    (unverified quote)
                  </span>
                )}
              </p>
            )}

            {badgeKind !== "unclear" &&
              pt.clarifiedByUser &&
              pt.originalQuote &&
              pt.originalQuote !== pt.quote && (
                <p className="mt-1 text-[11px] text-[#94A8CE] leading-relaxed">
                  <span className="font-semibold">Original quote:</span>{" "}
                  <span className="italic">&ldquo;{pt.originalQuote}&rdquo;</span>
                </p>
              )}

            {badgeKind === "unclear" && pt.reason && (
              <p className="mt-1.5 text-xs text-[#FDE68A]">
                <span className="font-semibold">Why flagged:</span> {pt.reason}
              </p>
            )}

            {badgeKind === "unclear" && pt.clarificationFeedback && (
              <div className="mt-2 rounded-lg border border-[#FBBF24]/40 bg-[#F59E0B]/10 px-3 py-2 text-xs text-[#FDE68A] flex flex-wrap items-center justify-between gap-2">
                <span>{pt.clarificationFeedback}</span>
                {onJumpToReply && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onJumpToReply();
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-[#FBBF24]/50 px-2.5 py-0.5 text-[11px] font-medium text-[#FEF08A] hover:bg-[#F59E0B]/20 cursor-pointer shrink-0"
                  >
                    <MessageSquare className="h-3 w-3" aria-hidden="true" />
                    Go to Client Reply
                  </button>
                )}
              </div>
            )}
          </>
        )}

        <div
          className="mt-3 flex flex-wrap items-center gap-2 pt-2.5 border-t border-white/10"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => {
              onUpdatePointReview(pt.id, isApproved ? "pending" : "approved");
            }}
            aria-label={
              badgeKind === "unclear"
                ? `Mark as reviewed ${pt.originalText ?? pt.text}`
                : `Approve ${pt.originalText ?? pt.text}`
            }
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
              isApproved
                ? "bg-[#22C55E] text-[#041D0E] font-semibold"
                : "border border-white/15 text-[#E2ECFF] hover:border-[#4ADE80] hover:text-[#86EFAC]"
            }`}
          >
            <Check className="h-3 w-3" aria-hidden="true" />
            {badgeKind === "unclear" ? "Mark as reviewed" : "Approve"}
          </button>
          <button
            type="button"
            onClick={() => startEditPoint(pt)}
            aria-label={`Edit ${pt.originalText ?? pt.text}`}
            className="inline-flex items-center gap-1 rounded-full border border-white/15 px-3 py-1 text-xs font-medium text-[#E2ECFF] hover:border-[#00F5D4] hover:text-[#00F5D4] cursor-pointer"
          >
            <Edit3 className="h-3 w-3" aria-hidden="true" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => onUpdatePointReview(pt.id, isRejected ? "pending" : "rejected")}
            aria-label={`Reject ${pt.originalText ?? pt.text}`}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
              isRejected
                ? "bg-[#F43F5E] text-white font-semibold"
                : "border border-white/15 text-[#E2ECFF] hover:border-[#FB7185] hover:text-[#FDA4AF]"
            }`}
          >
            <X className="h-3 w-3" aria-hidden="true" />
            Reject
          </button>
        </div>
      </div>
    );
  };

  return (
    <section aria-label="Extracted evidence cards" className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="section-tag mb-1.5">Evidence Review</span>
          <h2 className="text-base font-semibold text-white">Verified points &amp; gaps</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onApproveAllVerified && eligibleApproveAllIds.length > 0 && (
            <button
              type="button"
              onClick={() => onApproveAllVerified(eligibleApproveAllIds)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#4ADE80]/50 bg-[#22C55E]/15 px-3 py-1.5 text-xs font-medium text-[#86EFAC] hover:bg-[#22C55E]/25 cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Approve all verified ({eligibleApproveAllIds.length})
            </button>
          )}
          {onUndoApproveAll && undoApproveCount > 0 && (
            <button
              type="button"
              onClick={onUndoApproveAll}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/5 px-3 py-1.5 text-xs font-medium text-[#E2ECFF] hover:border-[#00F5D4]/60 hover:text-[#00F5D4] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Undo ({undoApproveCount})
            </button>
          )}
          <div className="text-xs font-medium text-[#00F5D4] tabular-nums rounded-full border border-[#00F5D4]/35 bg-[#062229]/80 px-3.5 py-1.5">
            Reviewed {totalReviewed} of {totalReviewable}
          </div>
        </div>
      </div>

      {/* Group 1: Confirmed requirements */}
      <div
        className="space-y-2.5"
        onMouseEnter={() => onHoverGroup?.("confirmed")}
        onMouseLeave={() => onHoverGroup?.(null)}
      >
        <button
          type="button"
          aria-expanded={mobileOpenGroups.confirmedReqs}
          onClick={() => toggleMobileGroup("confirmedReqs")}
          className="sm:hidden w-full flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#070F26]/70 px-3.5 py-2.5 text-left text-sm font-semibold text-white cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-[#4ADE80]" aria-hidden="true" />
            Confirmed requirements
            <span className="text-xs font-normal text-[#94A8CE] tabular-nums">
              ({confirmedReqs.length})
            </span>
          </span>
          <ChevronDown
            className={`h-4 w-4 text-[#94A8CE] transition-transform ${
              mobileOpenGroups.confirmedReqs ? "rotate-180" : ""
            }`}
            aria-hidden="true"
          />
        </button>
        <h3 className="hidden sm:flex text-sm font-semibold text-white items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-[#4ADE80]" aria-hidden="true" />
          Confirmed requirements
          <span className="text-xs font-normal text-[#94A8CE] tabular-nums">
            ({confirmedReqs.length})
          </span>
        </h3>
        <div className={mobileOpenGroups.confirmedReqs ? "block" : "hidden sm:block"}>
          {confirmedReqs.length > 0 ? (
            <div className="space-y-2.5">
              {confirmedReqs.map((pt, idx) => renderPointCard(pt, "requirement", idx))}
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-white/15 bg-[#070F26]/55 px-4 py-3 text-xs text-[#94A8CE]">
              No verified requirements extracted yet.
            </p>
          )}
        </div>
      </div>

      {/* Group 2: Confirmed context facts */}
      <div
        className="space-y-2.5"
        onMouseEnter={() => onHoverGroup?.("confirmed")}
        onMouseLeave={() => onHoverGroup?.(null)}
      >
        <button
          type="button"
          aria-expanded={mobileOpenGroups.confirmedCtx}
          onClick={() => toggleMobileGroup("confirmedCtx")}
          className="sm:hidden w-full flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#070F26]/70 px-3.5 py-2.5 text-left text-sm font-semibold text-white cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Info className="h-4 w-4 text-[#4ADE80]" aria-hidden="true" />
            Confirmed context facts
            <span className="text-xs font-normal text-[#94A8CE] tabular-nums">
              ({confirmedCtx.length})
            </span>
          </span>
          <ChevronDown
            className={`h-4 w-4 text-[#94A8CE] transition-transform ${
              mobileOpenGroups.confirmedCtx ? "rotate-180" : ""
            }`}
            aria-hidden="true"
          />
        </button>
        <h3 className="hidden sm:flex text-sm font-semibold text-white items-center gap-2">
          <Info className="h-4 w-4 text-[#4ADE80]" aria-hidden="true" />
          Confirmed context facts
          <span className="text-xs font-normal text-[#94A8CE] tabular-nums">
            ({confirmedCtx.length})
          </span>
        </h3>
        <div className={mobileOpenGroups.confirmedCtx ? "block" : "hidden sm:block"}>
          {confirmedCtx.length > 0 ? (
            <div className="space-y-2.5">
              {confirmedCtx.map((pt, idx) => renderPointCard(pt, "context_fact", idx))}
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-white/15 bg-[#070F26]/55 px-4 py-3 text-xs text-[#94A8CE]">
              No business or client context facts stated in the request.
            </p>
          )}
        </div>
      </div>

      {/* Group 3: Unclear */}
      <div
        className="space-y-2.5"
        onMouseEnter={() => onHoverGroup?.("unclear")}
        onMouseLeave={() => onHoverGroup?.(null)}
      >
        <button
          type="button"
          aria-expanded={mobileOpenGroups.unclear}
          onClick={() => toggleMobileGroup("unclear")}
          className="sm:hidden w-full flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#070F26]/70 px-3.5 py-2.5 text-left text-sm font-semibold text-white cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <HelpCircle className="h-4 w-4 text-[#FBBF24]" aria-hidden="true" />
            Unclear
            <span className="text-xs font-normal text-[#94A8CE] tabular-nums">
              ({openUnclearPoints.length})
            </span>
          </span>
          <ChevronDown
            className={`h-4 w-4 text-[#94A8CE] transition-transform ${
              mobileOpenGroups.unclear ? "rotate-180" : ""
            }`}
            aria-hidden="true"
          />
        </button>
        <h3 className="hidden sm:flex text-sm font-semibold text-white items-center gap-2">
          <HelpCircle className="h-4 w-4 text-[#FBBF24]" aria-hidden="true" />
          Unclear
          <span className="text-xs font-normal text-[#94A8CE] tabular-nums">
            ({openUnclearPoints.length})
          </span>
        </h3>
        <div className={mobileOpenGroups.unclear ? "space-y-2.5" : "hidden sm:block sm:space-y-2.5"}>
          {openUnclearPoints.length > 0 ? (
            <div className="space-y-2.5">
              {openUnclearPoints.map((pt, idx) => renderPointCard(pt, "unclear", idx))}
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-white/15 bg-[#070F26]/55 px-4 py-3 text-xs text-[#94A8CE]">
              No open vague or unverified items flagged.
            </p>
          )}

          {resolvedUnclearPoints.length > 0 && (
            <details className="rounded-xl border border-[#22C55E]/25 bg-[#051412]/50 px-3.5 py-2.5">
              <summary className="cursor-pointer text-xs font-semibold text-[#86EFAC] select-none">
                Resolved ({resolvedUnclearPoints.length})
              </summary>
              <div className="mt-2.5 space-y-2.5">
                {resolvedUnclearPoints.map((pt, idx) => renderPointCard(pt, "unclear", idx))}
              </div>
            </details>
          )}
        </div>
      </div>

      {/* Group 4: Potential missing decisions */}
      <div
        className="space-y-2.5"
        onMouseEnter={() => onHoverGroup?.("missing")}
        onMouseLeave={() => onHoverGroup?.(null)}
      >
        <button
          type="button"
          aria-expanded={mobileOpenGroups.missing}
          onClick={() => toggleMobileGroup("missing")}
          className="w-full flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#070F26]/70 px-3.5 py-2.5 text-left text-sm font-semibold text-white hover:border-white/20 cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-[#FB7185]" aria-hidden="true" />
            <span className="sm:hidden">Missing</span>
            <span className="hidden sm:inline">Potential missing decisions (from checklist, not stated by client)</span>
            <span className="text-xs font-normal text-[#94A8CE] tabular-nums">
              ({missingDecisions.length})
            </span>
          </span>
          <ChevronDown
            className={`h-4 w-4 text-[#94A8CE] transition-transform ${
              mobileOpenGroups.missing ? "rotate-180" : ""
            }`}
            aria-hidden="true"
          />
        </button>
        <div className={mobileOpenGroups.missing ? "space-y-2.5" : "hidden"}>
        {missingDecisions.length > 0 ? (
          <div className="space-y-2.5">
            {missingDecisions.map((d, idx) => {
              const isEditing = editingId === `missing-${d.checklistId}`;
              const isApproved = d.reviewStatus === "approved";
              const isRejected = d.reviewStatus === "rejected";

              return (
                <div
                  key={d.checklistId}
                  style={{ animationDelay: `${Math.min(idx * 60, 420)}ms` }}
                  className={`card-missing rounded-2xl p-4 animate-card-in ${
                    isRejected ? "opacity-50" : ""
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FB7185]/50 bg-[#F43F5E]/20 px-2.5 py-0.5 text-[11px] font-semibold text-[#FECDD3]">
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        Missing
                      </span>
                      <span className="inline-flex items-center rounded-full bg-white/8 border border-white/12 px-2.5 py-0.5 text-[11px] font-medium text-[#CBD5E1]">
                        Checklist
                      </span>
                      <span className="text-[11px] text-[#FDA4AF]/90 tabular-nums">
                        Impact weight {d.weight}
                      </span>
                    </div>
                    {isApproved && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#4ADE80]">
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Approved
                      </span>
                    )}
                    {isRejected && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#FDA4AF]">
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        Dismissed
                      </span>
                    )}
                  </div>

                  {isEditing ? (() => {
                    const liveMissingMatch = missingEvidenceQuote.trim()
                      ? verifyQuoteAcrossSources(missingEvidenceQuote.trim(), quoteSources)
                      : null;
                    const missingVagueCheck = liveMissingMatch
                      ? isVagueOnlyQuote(liveMissingMatch.matchedQuote)
                      : { isVagueOnly: false };
                    const canConfirmMissing =
                      Boolean(editValue.trim()) &&
                      !isChecklistPlaceholderValue(editValue) &&
                      Boolean(liveMissingMatch) &&
                      !missingVagueCheck.isVagueOnly;

                    return (
                      <div className="space-y-2 my-2">
                        <label
                          className="block text-[11px] font-medium text-[#CBD5E1]"
                          htmlFor={`edit-miss-${d.checklistId}`}
                        >
                          Confirmed value
                        </label>
                        <input
                          id={`edit-miss-${d.checklistId}`}
                          type="text"
                          value={editValue}
                          onChange={(e) => setEditValue(e.target.value)}
                          placeholder="Short value, e.g. About 3000 rupees"
                          className="w-full rounded-lg border border-[#00F5D4]/60 bg-[#040A1A] px-3 py-1.5 text-sm text-white"
                        />
                        <label
                          className="block text-[11px] font-medium text-[#CBD5E1]"
                          htmlFor={`edit-miss-quote-${d.checklistId}`}
                        >
                          Client&apos;s exact words (copy from their message or reply)
                        </label>
                        <textarea
                          id={`edit-miss-quote-${d.checklistId}`}
                          rows={2}
                          value={missingEvidenceQuote}
                          onChange={(e) => setMissingEvidenceQuote(e.target.value)}
                          placeholder="Paste exact wording from the request or client reply"
                          className="w-full rounded-lg border border-white/20 bg-[#040A1A] px-3 py-1.5 text-xs text-[#E2ECFF]"
                        />
                        <p className="text-[11px] text-[#94A8CE]">
                          No message about this yet? Click Add client reply and paste what the client said.
                        </p>
                        {!liveMissingMatch ? (
                          <p className="text-[11px] text-[#FDA4AF]">{UNMATCHED_QUOTE_MESSAGE}</p>
                        ) : missingVagueCheck.isVagueOnly ? (
                          <p className="text-[11px] text-[#FDE68A]">{VAGUE_QUOTE_MESSAGE}</p>
                        ) : checklistPromptId === d.checklistId &&
                          (!editValue.trim() || isChecklistPlaceholderValue(editValue)) ? (
                          <p className="text-[11px] text-[#FDE68A]">
                            Enter a confirmed value before confirming this decision.
                          </p>
                        ) : (
                          <p className="text-[11px] text-[#4ADE80]">
                            Verified match in {liveMissingMatch.sourceLabel}.
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={!canConfirmMissing}
                            onClick={() => {
                              if (canConfirmMissing) {
                                onEditDecisionNote(
                                  d.checklistId,
                                  editValue.trim(),
                                  missingEvidenceQuote.trim(),
                                );
                                setChecklistPromptId(null);
                                setMissingEvidenceQuote("");
                                setEditingId(null);
                              } else {
                                setChecklistPromptId(d.checklistId);
                              }
                            }}
                            className="cta-cyan-solid rounded-full px-3.5 py-1 text-xs cursor-pointer disabled:cursor-not-allowed disabled:opacity-45"
                          >
                            Save &amp; approve
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setChecklistPromptId(null);
                              setMissingEvidenceQuote("");
                              setEditingId(null);
                            }}
                            className="cta-ghost rounded-full px-3.5 py-1 text-xs font-medium cursor-pointer"
                          >
                            Cancel
                          </button>
                          {onJumpToReply && (
                            <button
                              type="button"
                              onClick={() => {
                                setChecklistPromptId(null);
                                setMissingEvidenceQuote("");
                                setEditingId(null);
                                onJumpToReply();
                              }}
                              className="inline-flex items-center gap-1 rounded-full border border-[#38F2CF]/35 px-3 py-1 text-xs font-medium text-[#38F2CF] hover:bg-[#38F2CF]/10 cursor-pointer"
                            >
                              <MessageSquare className="h-3 w-3" aria-hidden="true" />
                              Add client reply
                            </button>
                          )}
                        </div>
                        {!canConfirmMissing && (
                          <p className="text-[11px] text-[#FDA4AF]">
                            Save &amp; approve is disabled:{" "}
                            {!editValue.trim() || isChecklistPlaceholderValue(editValue)
                              ? "value is empty."
                              : !liveMissingMatch
                                ? "these words are not in any client message."
                                : "value is too vague."}
                          </p>
                        )}
                      </div>
                    );
                  })() : (
                    <>
                      <p className={`text-sm font-medium text-white ${isRejected ? "line-through" : ""}`}>
                        {d.label}
                      </p>
                      <p className="mt-1 text-xs text-[#E2E8F0]/80">
                        {d.summary} &mdash; add an exact non-vague quote from the client&apos;s request or reply to confirm.
                      </p>
                    </>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-2 pt-2.5 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => {
                        if (isApproved) {
                          onUpdateDecisionReview(d.checklistId, "pending");
                          return;
                        }
                        setEditingId(`missing-${d.checklistId}`);
                        setEditValue(isChecklistPlaceholderValue(d.summary) ? "" : d.summary);
                        setMissingEvidenceQuote("");
                        setChecklistPromptId(d.checklistId);
                      }}
                      aria-label={`Approve missing decision ${d.label}`}
                      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium cursor-pointer ${
                        isApproved
                          ? "bg-[#22C55E] text-[#041D0E] font-semibold"
                          : "border border-white/15 text-[#E2ECFF] hover:border-[#4ADE80] hover:text-[#86EFAC]"
                      }`}
                    >
                      <Check className="h-3 w-3" aria-hidden="true" />
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(`missing-${d.checklistId}`);
                        setEditValue(isChecklistPlaceholderValue(d.summary) ? "" : d.summary);
                        setMissingEvidenceQuote("");
                        setChecklistPromptId(null);
                      }}
                      aria-label={`Edit missing decision ${d.label}`}
                      className="inline-flex items-center gap-1 rounded-full border border-white/15 px-3 py-1 text-xs font-medium text-[#E2ECFF] hover:border-[#00F5D4] hover:text-[#00F5D4] cursor-pointer"
                    >
                      <Edit3 className="h-3 w-3" aria-hidden="true" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setChecklistPromptId(null);
                        onUpdateDecisionReview(d.checklistId, isRejected ? "pending" : "rejected");
                      }}
                      aria-label={`Reject missing decision ${d.label}`}
                      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium cursor-pointer ${
                        isRejected
                          ? "bg-[#F43F5E] text-white font-semibold"
                          : "border border-white/15 text-[#E2ECFF] hover:border-[#FB7185] hover:text-[#FDA4AF]"
                      }`}
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                      Reject
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="rounded-xl border border-dashed border-white/15 bg-[#070F26]/55 px-4 py-3 text-xs text-[#94A8CE]">
            All checklist decisions have been addressed.
          </p>
        )}

        {approvedChecklistDecisions.length > 0 && (
          <div className="space-y-2.5 pt-3">
            <h4 className="text-xs font-semibold text-[#86EFAC] flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Confirmed checklist decisions ({approvedChecklistDecisions.length})
            </h4>
            {approvedChecklistDecisions.map((d, idx) => {
              const isEditing = editingId === `approved-checklist-${d.checklistId}`;
              return (
                <div
                  key={d.checklistId}
                  style={{ animationDelay: `${Math.min(idx * 50, 300)}ms` }}
                  className="card-confirmed rounded-2xl p-4 animate-card-in"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#4ADE80]/50 bg-[#22C55E]/20 px-2.5 py-0.5 text-[11px] font-semibold text-[#86EFAC]">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        Confirmed
                      </span>
                      <span className="inline-flex items-center rounded-full bg-white/8 border border-white/12 px-2.5 py-0.5 text-[11px] font-medium text-[#CBD5E1]">
                        {d.sourceLabel}
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#4ADE80]">
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      Approved
                    </span>
                  </div>

                  {isEditing ? (() => {
                    const liveEditMatch = missingEvidenceQuote.trim()
                      ? verifyQuoteAcrossSources(missingEvidenceQuote.trim(), quoteSources)
                      : null;
                    const editVagueCheck = liveEditMatch
                      ? isVagueOnlyQuote(liveEditMatch.matchedQuote)
                      : { isVagueOnly: false };
                    const canSaveEdit =
                      Boolean(editValue.trim()) &&
                      !isChecklistPlaceholderValue(editValue) &&
                      Boolean(liveEditMatch) &&
                      !editVagueCheck.isVagueOnly;

                    return (
                      <div className="space-y-2 my-2">
                        <label className="sr-only" htmlFor={`edit-approved-chk-${d.checklistId}`}>
                          Edit confirmed checklist decision
                        </label>
                        <input
                          id={`edit-approved-chk-${d.checklistId}`}
                          type="text"
                          value={editValue}
                          onChange={(e) => setEditValue(e.target.value)}
                          placeholder="Short value, e.g. About 3000 rupees"
                          className="w-full rounded-lg border border-[#00F5D4]/60 bg-[#040A1A] px-3 py-1.5 text-sm text-white"
                        />
                        <textarea
                          rows={2}
                          value={missingEvidenceQuote}
                          onChange={(e) => setMissingEvidenceQuote(e.target.value)}
                          placeholder="Paste exact wording from the request or client reply"
                          className="w-full rounded-lg border border-white/20 bg-[#040A1A] px-3 py-1.5 text-xs text-[#E2ECFF]"
                        />
                        {!liveEditMatch ? (
                          <p className="text-[11px] text-[#FDA4AF]">{UNMATCHED_QUOTE_MESSAGE}</p>
                        ) : editVagueCheck.isVagueOnly ? (
                          <p className="text-[11px] text-[#FDE68A]">{VAGUE_QUOTE_MESSAGE}</p>
                        ) : (
                          <p className="text-[11px] text-[#4ADE80]">
                            Verified match in {liveEditMatch.sourceLabel}.
                          </p>
                        )}
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={!canSaveEdit}
                            onClick={() => {
                              if (canSaveEdit) {
                                onEditDecisionNote(
                                  d.checklistId,
                                  editValue.trim(),
                                  missingEvidenceQuote.trim(),
                                );
                                setMissingEvidenceQuote("");
                                setEditingId(null);
                              }
                            }}
                            className="cta-cyan-solid rounded-full px-3.5 py-1 text-xs cursor-pointer disabled:cursor-not-allowed disabled:opacity-45"
                          >
                            Save update
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMissingEvidenceQuote("");
                              setEditingId(null);
                            }}
                            className="cta-ghost rounded-full px-3.5 py-1 text-xs font-medium cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    );
                  })() : (
                    <>
                      <p className="text-sm font-medium text-white">{d.label}</p>
                      <p className="mt-1 text-xs text-[#D6E0F5]">{d.summary}</p>
                    </>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-2 pt-2.5 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => onUpdateDecisionReview(d.checklistId, "pending")}
                      aria-label={`Unapprove checklist decision ${d.label}`}
                      className="inline-flex items-center gap-1 rounded-full bg-[#22C55E] px-3 py-1 text-xs font-semibold text-[#041D0E] cursor-pointer"
                    >
                      <Check className="h-3 w-3" aria-hidden="true" />
                      Approved
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(`approved-checklist-${d.checklistId}`);
                        setEditValue(d.summary);
                        setMissingEvidenceQuote("");
                      }}
                      aria-label={`Edit confirmed checklist decision ${d.label}`}
                      className="inline-flex items-center gap-1 rounded-full border border-white/15 px-3 py-1 text-xs font-medium text-[#E2ECFF] hover:border-[#00F5D4] hover:text-[#00F5D4] cursor-pointer"
                    >
                      <Edit3 className="h-3 w-3" aria-hidden="true" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateDecisionReview(d.checklistId, "rejected")}
                      aria-label={`Reject confirmed checklist decision ${d.label}`}
                      className="inline-flex items-center gap-1 rounded-full border border-white/15 px-3 py-1 text-xs font-medium text-[#E2ECFF] hover:border-[#FB7185] hover:text-[#FDA4AF] cursor-pointer"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                      Reject
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        </div>
      </div>
    </section>
  );
}
