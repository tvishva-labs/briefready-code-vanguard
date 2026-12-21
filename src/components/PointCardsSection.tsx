import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Edit3,
  HelpCircle,
  Info,
  X,
} from "lucide-react";
import type { Decision, Point, ReviewStatus } from "../types.ts";

interface PointCardsSectionProps {
  points: Point[];
  decisions: Decision[];
  selectedPointId: string | null;
  onSelectPoint: (pointId: string) => void;
  onUpdatePointReview: (pointId: string, status: ReviewStatus) => void;
  onEditPointText: (pointId: string, newText: string, newReason?: string) => void;
  onUpdateDecisionReview: (checklistId: Decision["checklistId"], status: ReviewStatus) => void;
  onEditDecisionNote: (checklistId: Decision["checklistId"], newText: string) => void;
  onHoverGroup?: (group: "confirmed" | "unclear" | "missing" | null) => void;
}

export function PointCardsSection({
  points,
  decisions,
  selectedPointId,
  onSelectPoint,
  onUpdatePointReview,
  onEditPointText,
  onUpdateDecisionReview,
  onEditDecisionNote,
  onHoverGroup,
}: PointCardsSectionProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [editReason, setEditReason] = useState("");
  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  useEffect(() => {
    if (!selectedPointId) return;
    const el = cardRefs.current.get(selectedPointId);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [selectedPointId]);

  const confirmedReqs = points.filter((p) => p.kind === "requirement" && p.quoteVerified);
  const confirmedCtx = points.filter((p) => p.kind === "context_fact" && p.quoteVerified);
  const unclearPoints = points.filter((p) => p.kind === "unclear" || !p.quoteVerified);
  const missingDecisions = decisions.filter((d) => d.state === "missing");

  const reviewedPoints = points.filter(
    (p) => p.reviewStatus === "approved" || p.reviewStatus === "rejected",
  ).length;
  const reviewedMissing = missingDecisions.filter(
    (d) => d.reviewStatus === "approved" || d.reviewStatus === "rejected",
  ).length;
  const totalReviewable = points.length + missingDecisions.length;
  const totalReviewed = reviewedPoints + reviewedMissing;

  const startEditPoint = (pt: Point) => {
    setEditingId(pt.id);
    setEditValue(pt.text);
    setEditReason(pt.reason || "");
  };

  const saveEditPoint = (pt: Point) => {
    if (editValue.trim()) {
      onEditPointText(pt.id, editValue.trim(), pt.kind === "unclear" ? editReason.trim() : undefined);
    }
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
                className={`h-3.5 w-3.5 shrink-0 ${badgeKind === "unclear" ? "animate-live-pulse" : ""}`}
                aria-hidden="true"
              />
              {badgeLabel}
            </span>
            <span className="inline-flex items-center rounded-full bg-white/8 border border-white/12 px-2.5 py-0.5 text-[11px] font-medium text-[#CBD5E1]">
              {pt.sourceLabel}
            </span>
            {pt.needsHumanReview && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#F43F5E]/20 border border-[#F43F5E]/45 px-2.5 py-0.5 text-[11px] font-medium text-[#FDA4AF]">
                <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                Needs human review
              </span>
            )}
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
              Rejected
            </span>
          )}
        </div>

        {isEditing ? (
          <div className="space-y-2 my-2" onClick={(e) => e.stopPropagation()}>
            <label className="sr-only" htmlFor={`edit-pt-${pt.id}`}>
              Edit item text
            </label>
            <input
              id={`edit-pt-${pt.id}`}
              type="text"
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              className="w-full rounded-lg border border-[#00F5D4]/60 bg-[#040A1A] px-3 py-1.5 text-sm text-white"
            />
            {pt.kind === "unclear" && (
              <div>
                <label className="sr-only" htmlFor={`edit-reason-${pt.id}`}>
                  Edit vagueness reason
                </label>
                <input
                  id={`edit-reason-${pt.id}`}
                  type="text"
                  placeholder="Why it is vague"
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  className="w-full rounded-lg border border-white/15 bg-[#040A1A] px-3 py-1.5 text-xs text-[#E2ECFF]"
                />
              </div>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => saveEditPoint(pt)}
                className="cta-cyan-solid rounded-full px-3.5 py-1 text-xs cursor-pointer"
              >
                Save edit
              </button>
              <button
                type="button"
                onClick={() => setEditingId(null)}
                className="cta-ghost rounded-full px-3.5 py-1 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className={`text-sm font-medium text-white ${isRejected ? "line-through" : ""}`}>
              {pt.text}
            </p>
            {pt.quote && (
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
            {badgeKind === "unclear" && pt.reason && (
              <p className="mt-1.5 text-xs text-[#FDE68A]">
                <span className="font-semibold">Why flagged:</span> {pt.reason}
              </p>
            )}
          </>
        )}

        <div
          className="mt-3 flex flex-wrap items-center gap-2 pt-2.5 border-t border-white/10"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => onUpdatePointReview(pt.id, isApproved ? "pending" : "approved")}
            aria-label={`Approve ${pt.text}`}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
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
            onClick={() => startEditPoint(pt)}
            aria-label={`Edit ${pt.text}`}
            className="inline-flex items-center gap-1 rounded-full border border-white/15 px-3 py-1 text-xs font-medium text-[#E2ECFF] hover:border-[#00F5D4] hover:text-[#00F5D4] cursor-pointer"
          >
            <Edit3 className="h-3 w-3" aria-hidden="true" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => onUpdatePointReview(pt.id, isRejected ? "pending" : "rejected")}
            aria-label={`Reject ${pt.text}`}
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
        <div className="text-xs font-medium text-[#00F5D4] tabular-nums rounded-full border border-[#00F5D4]/35 bg-[#062229]/80 px-3.5 py-1.5">
          Reviewed {totalReviewed} of {totalReviewable}
        </div>
      </div>

      {/* Group 1: Confirmed requirements */}
      <div
        className="space-y-2.5"
        onMouseEnter={() => onHoverGroup?.("confirmed")}
        onMouseLeave={() => onHoverGroup?.(null)}
      >
        <h3 className="text-sm font-semibold text-white flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-[#4ADE80]" aria-hidden="true" />
          Confirmed requirements
          <span className="text-xs font-normal text-[#94A8CE] tabular-nums">
            ({confirmedReqs.length})
          </span>
        </h3>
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

      {/* Group 2: Confirmed context facts */}
      <div
        className="space-y-2.5"
        onMouseEnter={() => onHoverGroup?.("confirmed")}
        onMouseLeave={() => onHoverGroup?.(null)}
      >
        <h3 className="text-sm font-semibold text-white flex items-center gap-2">
          <Info className="h-4 w-4 text-[#4ADE80]" aria-hidden="true" />
          Confirmed context facts
          <span className="text-xs font-normal text-[#94A8CE] tabular-nums">
            ({confirmedCtx.length})
          </span>
        </h3>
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

      {/* Group 3: Unclear */}
      <div
        className="space-y-2.5"
        onMouseEnter={() => onHoverGroup?.("unclear")}
        onMouseLeave={() => onHoverGroup?.(null)}
      >
        <h3 className="text-sm font-semibold text-white flex items-center gap-2">
          <HelpCircle className="h-4 w-4 text-[#FBBF24]" aria-hidden="true" />
          Unclear
          <span className="text-xs font-normal text-[#94A8CE] tabular-nums">
            ({unclearPoints.length})
          </span>
        </h3>
        {unclearPoints.length > 0 ? (
          <div className="space-y-2.5">
            {unclearPoints.map((pt, idx) => renderPointCard(pt, "unclear", idx))}
          </div>
        ) : (
          <p className="rounded-xl border border-dashed border-white/15 bg-[#070F26]/55 px-4 py-3 text-xs text-[#94A8CE]">
            No vague or unverified items flagged.
          </p>
        )}
      </div>

      {/* Group 4: Potential missing decisions */}
      <div
        className="space-y-2.5"
        onMouseEnter={() => onHoverGroup?.("missing")}
        onMouseLeave={() => onHoverGroup?.(null)}
      >
        <h3 className="text-sm font-semibold text-white flex items-center gap-2">
          <AlertCircle className="h-4 w-4 text-[#FB7185]" aria-hidden="true" />
          Potential missing decisions (from checklist, not stated by client)
          <span className="text-xs font-normal text-[#94A8CE] tabular-nums">
            ({missingDecisions.length})
          </span>
        </h3>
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

                  {isEditing ? (
                    <div className="space-y-2 my-2">
                      <label className="sr-only" htmlFor={`edit-miss-${d.checklistId}`}>
                        Edit missing decision note
                      </label>
                      <input
                        id={`edit-miss-${d.checklistId}`}
                        type="text"
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        className="w-full rounded-lg border border-[#00F5D4]/60 bg-[#040A1A] px-3 py-1.5 text-sm text-white"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (editValue.trim()) {
                              onEditDecisionNote(d.checklistId, editValue.trim());
                            }
                            setEditingId(null);
                          }}
                          className="cta-cyan-solid rounded-full px-3.5 py-1 text-xs cursor-pointer"
                        >
                          Save edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="cta-ghost rounded-full px-3.5 py-1 text-xs font-medium cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <p className={`text-sm font-medium text-white ${isRejected ? "line-through" : ""}`}>
                        {d.label}
                      </p>
                      <p className="mt-1 text-xs text-[#E2E8F0]/80">
                        {d.summary} &mdash; built-in checklist item, so no source quote is needed.
                      </p>
                    </>
                  )}

                  <div className="mt-3 flex flex-wrap items-center gap-2 pt-2.5 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => onUpdateDecisionReview(d.checklistId, isApproved ? "pending" : "approved")}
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
                        setEditValue(d.summary);
                      }}
                      aria-label={`Edit missing decision ${d.label}`}
                      className="inline-flex items-center gap-1 rounded-full border border-white/15 px-3 py-1 text-xs font-medium text-[#E2ECFF] hover:border-[#00F5D4] hover:text-[#00F5D4] cursor-pointer"
                    >
                      <Edit3 className="h-3 w-3" aria-hidden="true" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateDecisionReview(d.checklistId, isRejected ? "pending" : "rejected")}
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
            All checklist decisions have been addressed by the client.
          </p>
        )}
      </div>
    </section>
  );
}
