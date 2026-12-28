import { CATEGORY_LABELS, getChecklistForCategory } from "../data/checklist.ts";
import {
  buildAssumptionGuard,
  createInitialSubFields,
  generateBrief,
  generateDeliverables,
  syncMarkdownBrief,
} from "./brief.ts";
import { runFallbackAnalysis } from "./fallback.ts";
import {
  AI_CONFLICT_CHECK_SKIPPED_MESSAGE,
  collectPageNames,
  createChangedDecisionIssue,
  detectDeterministicIssues,
  getOpenContradictionChecklistIds,
  verifyAiConflictSuggestions,
} from "./conflicts.ts";
import {
  CHUNK_THRESHOLD_CHARS,
  correctQuotesWithGemini,
  detectConflictsWithGemini,
  extractPointsWithGemini,
  extractReplyWithGemini,
  formatFallbackReason,
  GeminiServiceError,
  generateAnalysisId,
  splitTextIntoSentenceChunks,
} from "./gemini.ts";
import { rankQuestions } from "./ranker.ts";
import { calculateReadiness } from "./readiness.ts";
import {
  detectInjectionMatches,
  findVagueHighlights,
  isPointInjectionLike,
  isVagueOnlyQuote,
  normalise,
  type QuoteSource,
  validateEvidence,
  verifyQuoteAcrossSources,
  verifyQuoteSpan,
} from "./validator.ts";
import type {
  AgentState,
  AgentStep,
  ChecklistApprovalRecord,
  ChecklistId,
  ChecklistItem,
  Decision,
  DecisionState,
  HistoryEventType,
  IssueResolution,
  Point,
  ProjectCategory,
  ProjectHistoryEvent,
  ProjectIssue,
  RawConflictSuggestion,
  RawExtractionResult,
  RawReplyExtractionResult,
  ReviewStatus,
  SubFieldKey,
  SubFieldState,
  WhatChangedRow,
} from "../types.ts";
import {
  checkInput,
  detectProjectType,
  type Expected,
  type InputCheck,
  PROJECT_TYPE_CASES,
  type ProjectTypeDecision,
  type ProjectTypeResult,
  runProjectTypeChecks,
} from "./projectType.ts";

export {
  checkInput,
  detectProjectType,
  type Expected,
  type InputCheck,
  PROJECT_TYPE_CASES,
  type ProjectTypeDecision,
  type ProjectTypeResult,
  runProjectTypeChecks,
};

const analysisCache = new Map<string, AgentState>();

export function clearAnalysisCache(): void {
  analysisCache.clear();
}

export interface OrchestratorCallbacks {
  onStep?: (step: AgentStep) => void;
  onRateLimitWait?: (retryAfterSeconds: number, message: string) => Promise<void>;
}

export function retrieveChecklist(projectTypeOrCategory: ProjectCategory | string): ChecklistItem[] {
  const lower = String(projectTypeOrCategory || "").toLowerCase();
  if (lower === "mobile_app" || lower.includes("mobile app")) {
    return getChecklistForCategory("mobile_app");
  }
  if (lower === "ecommerce" || lower.includes("e-commerce") || lower.includes("ecommerce")) {
    return getChecklistForCategory("ecommerce");
  }
  if (lower === "website" || lower.includes("website")) {
    return getChecklistForCategory("website");
  }
  return [];
}

function normalizeChecklistId(
  raw: string | null | undefined,
  category: ProjectCategory = "website",
): ChecklistId | null {
  if (!raw) return null;
  const valid = getChecklistForCategory(category).some((c) => c.id === raw);
  return valid ? (raw as ChecklistId) : null;
}

function formatDecisionStatus(state: DecisionState, summary?: string): string {
  if (state === "not_required") return "Not required";
  if (state === "confirmed") return summary && summary !== "To be confirmed" ? summary : "Confirmed";
  if (state === "unclear") return summary && summary !== "To be confirmed" ? `Unclear (${summary})` : "Unclear";
  return "To be confirmed";
}

/**
 * J1: Downgrades any verified requirement point whose quote consists solely of vague words
 * to kind "unclear", preserving its verified quote and highlight span.
 */
export function downgradeVagueOnlyPoints(points: Point[]): Point[] {
  return points.map((pt) => {
    if (pt.kind !== "requirement" || !pt.quoteVerified) return pt;
    const vagueCheck = isVagueOnlyQuote(pt.quote);
    if (!vagueCheck.isVagueOnly || !vagueCheck.matchedTerm) return pt;
    return {
      ...pt,
      originalKind: pt.originalKind ?? "requirement",
      kind: "unclear",
      reason: `Vague term: ${vagueCheck.matchedTerm} has no measurable meaning`,
      vagueTerms: Array.from(new Set([...pt.vagueTerms, vagueCheck.matchedTerm])),
      needsHumanReview: true,
    };
  });
}

/**
 * Rewrites a title/value for a Confirmed card so it never contains the word "Unclear".
 */
export function sanitizeConfirmedTitle(raw: string): string {
  const cleaned = raw
    .replace(/\bunclear\b\s*[:\-–—]?\s*/gi, "")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s:,\-–—]+|[\s:,\-–—]+$/g, "")
    .trim();
  if (!cleaned) return "Confirmed detail";
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

/**
 * Checks whether an Unclear point has been resolved by a Confirmed decision for the
 * same checklist item (e.g. from a verified client reply).
 */
export function isUnclearPointResolved(
  pt: Point,
  decisions: Decision[],
): { resolved: boolean; value?: string; source?: string } {
  if (pt.kind !== "unclear" && pt.quoteVerified) {
    return { resolved: false };
  }
  if (pt.resolvedByValue && pt.resolvedBySource) {
    return {
      resolved: true,
      value: pt.resolvedByValue,
      source: pt.resolvedBySource,
    };
  }
  if (pt.checklistId) {
    const matching = decisions.find(
      (d) =>
        d.checklistId === pt.checklistId &&
        (d.state === "confirmed" || d.state === "not_required"),
    );
    if (matching) {
      return {
        resolved: true,
        value: matching.summary,
        source: matching.sourceLabel,
      };
    }
  }
  return { resolved: false };
}

function syncSubFieldsFromPoints(
  existing: Partial<Record<SubFieldKey, SubFieldState>>,
  points: Point[],
  category: ProjectCategory = "website",
): Partial<Record<SubFieldKey, SubFieldState>> {
  const next: Partial<Record<SubFieldKey, SubFieldState>> = { ...existing };

  const subFieldResolvedAt = new Map<SubFieldKey, number>();

  // Track request-level unresolved conflict flags so sibling requirement points
  // (e.g. shop/blog/careers/gallery) do not mask an explicit contradiction on the same checklist item.
  const conflictReasonByChecklist = new Map<ChecklistId, string>();
  for (const p of points) {
    if (
      p.reviewStatus !== "rejected" &&
      p.checklistId &&
      !p.sourceId.startsWith("reply-") &&
      p.kind === "unclear" &&
      p.reason &&
      /\b(conflict|contradict)/i.test(p.reason) &&
      !conflictReasonByChecklist.has(p.checklistId)
    ) {
      conflictReasonByChecklist.set(p.checklistId, p.reason);
    }
  }

  for (const p of points) {
    if (p.reviewStatus === "rejected" || !p.checklistId) continue;
    if (p.sourceId.startsWith("reply-") && !p.clarifiedByUser) continue;

    const hasRequestConflict =
      !p.sourceId.startsWith("reply-") && conflictReasonByChecklist.has(p.checklistId);
    const isConfirmed = p.kind !== "unclear" && p.quoteVerified && !hasRequestConflict;
    const targetState: DecisionState = isConfirmed ? "confirmed" : "unclear";
    const valueText = isConfirmed
      ? (p.clarifiedValue || p.text)
      : (hasRequestConflict ? conflictReasonByChecklist.get(p.checklistId)! : (p.reason || p.text));

    const mapToSubField = (key: SubFieldKey) => {
      const current = next[key];
      if (!current) return;
      const existingResolvedAt = subFieldResolvedAt.get(key) ?? 0;

      if (p.clarifiedByUser && isConfirmed) {
        if ((p.resolvedAt ?? 0) < existingResolvedAt) return;
        subFieldResolvedAt.set(key, p.resolvedAt ?? Date.now());
        next[key] = {
          ...current,
          state: "confirmed",
          value: valueText,
          quote: p.quote,
          sourceLabel: p.sourceLabel,
          sourceId: p.sourceId,
          quoteVerified: true,
          needsHumanReview: false,
        };
        return;
      }

      if (current.updatedAtReply) return;
      if (existingResolvedAt > 0) return;
      if (current.state === "confirmed" && targetState === "unclear" && !hasRequestConflict) return;
      next[key] = {
        ...current,
        state: targetState,
        value: valueText,
        quote: p.quote,
        sourceLabel: p.sourceLabel,
        sourceId: p.sourceId,
        quoteVerified: p.quoteVerified,
        needsHumanReview: p.needsHumanReview,
      };
    };

    if (p.checklistId === "content_provider") {
      const lower = `${p.text} ${p.quote}`.toLowerCase();
      const mentionsImages = /photo|image|picture|media|screenshot|icon/.test(lower);
      const mentionsText = /\b(text|copy|description|content|writing)\b/.test(lower);
      if (mentionsImages && !mentionsText) {
        mapToSubField("product_images");
      } else if (mentionsText && !mentionsImages) {
        mapToSubField("product_text");
      } else {
        mapToSubField("product_images");
        if (mentionsText) mapToSubField("product_text");
      }
      continue;
    }

    if (category === "website" && p.checklistId === "order_fulfilment_payment") {
      const lower = `${p.text} ${p.quote}`.toLowerCase();
      const mentionsPayment = /\b(pay|payment|upi|card|cod|cash|donate|donation)\b/.test(lower);
      const mentionsFulfil = /\b(pickup|pick-up|delivery|deliver|shipping|ship|store pickup)\b/.test(lower);
      if (mentionsPayment) mapToSubField("online_payment");
      if (mentionsFulfil) mapToSubField("order_fulfilment");
      if (!mentionsPayment && !mentionsFulfil) {
        mapToSubField("order_fulfilment");
      }
      continue;
    }

    mapToSubField(p.checklistId as SubFieldKey);
  }

  // Phase 2.1: Aggregate distinct confirmed page requirements instead of overwriting with the last point.
  if (category === "website" && next.pages && !next.pages.updatedAtReply) {
    const { names: pageNames, pointIds: pagePointIds } = collectPageNames(points);
    const hasPagesConflict = conflictReasonByChecklist.has("pages");
    if (pageNames.length > 0) {
      const aggregated = pageNames.join(", ");
      const firstPagePoint = points.find((p) => p.id === pagePointIds[0]);
      if (hasPagesConflict) {
        next.pages = {
          ...next.pages,
          state: "unclear",
          value: `${conflictReasonByChecklist.get("pages")!} (Requested pages: ${aggregated})`,
          quote: firstPagePoint?.quote,
          sourceLabel: firstPagePoint?.sourceLabel || "Request",
          sourceId: firstPagePoint?.sourceId || "request",
          quoteVerified: true,
          needsHumanReview: true,
        };
      } else {
        next.pages = {
          ...next.pages,
          state: "confirmed",
          value: aggregated,
          quote: firstPagePoint?.quote,
          sourceLabel: firstPagePoint?.sourceLabel || "Request",
          sourceId: firstPagePoint?.sourceId || "request",
          quoteVerified: true,
          needsHumanReview: false,
        };
      }
    }
  }

  return next;
}

function appendHistoryEvent(
  events: ProjectHistoryEvent[] | undefined,
  eventType: HistoryEventType,
  details: {
    decisionId?: string | null;
    oldValue?: string | null;
    newValue?: string | null;
    sourceQuote?: string | null;
    sourceLabel?: string | null;
  } = {},
): ProjectHistoryEvent[] {
  return [
    ...(events ?? []),
    {
      eventType,
      decisionId: details.decisionId ?? null,
      oldValue: details.oldValue ?? null,
      newValue: details.newValue ?? null,
      sourceQuote: details.sourceQuote ?? null,
      sourceLabel: details.sourceLabel ?? null,
      createdAt: new Date().toISOString(),
    },
  ];
}

export function buildDecisionsFromState(
  points: Point[],
  subFields: Partial<Record<SubFieldKey, SubFieldState>>,
  checklistApprovals: Partial<Record<ChecklistId, ChecklistApprovalRecord>> = {},
  dismissedChecklistIds: ChecklistId[] = [],
  category: ProjectCategory = "website",
  blockedChecklistIds: Set<ChecklistId> = new Set(),
): Decision[] {
  const activePoints = points.filter((p) => p.reviewStatus !== "rejected");
  const dismissedSet = new Set(dismissedChecklistIds);
  const checklist = getChecklistForCategory(category);

  return checklist.map((item) => {
    const relatedPoints = activePoints.filter((p) => p.checklistId === item.id);
    const evidenceIds = relatedPoints.map((p) => p.id);
    const needsReview = relatedPoints.some((p) => p.needsHumanReview);
    const allApproved = relatedPoints.length > 0 && relatedPoints.every((p) => p.reviewStatus === "approved");
    const reviewStatus: ReviewStatus = dismissedSet.has(item.id)
      ? "rejected"
      : allApproved
        ? "approved"
        : "pending";

    // Phase 2.8: An unresolved blocking contradiction prevents confirmation.
    if (blockedChecklistIds.has(item.id)) {
      const sfVal = subFields[item.id as SubFieldKey]?.value;
      const summary =
        sfVal && sfVal !== "To be confirmed" && /conflict|contradict/i.test(sfVal)
          ? sfVal
          : relatedPoints.find((p) => p.reason && /conflict|contradict/i.test(p.reason))?.reason ||
            "Unresolved contradiction — human decision required";
      return {
        checklistId: item.id,
        label: item.label,
        weight: item.weight,
        state: "unclear",
        summary,
        sourceLabel: relatedPoints[0]?.sourceLabel || "Conflict check",
        evidencePointIds: evidenceIds,
        needsHumanReview: true,
        reviewStatus: "pending",
        reason: summary,
      };
    }

    // Built-in checklist approval (explicitly requires no source quote)
    const approval = checklistApprovals[item.id];
    if (approval && approval.reviewStatus === "approved" && approval.value.trim()) {
      return {
        checklistId: item.id,
        label: item.label,
        weight: item.weight,
        state: approval.state,
        summary: approval.value.trim(),
        sourceLabel: approval.sourceLabel,
        evidencePointIds: evidenceIds,
        needsHumanReview: false,
        reviewStatus: "approved",
      };
    }

    if (item.id === "order_fulfilment_payment") {
      const op = subFields.online_payment;
      const of = subFields.order_fulfilment;
      const pap = subFields.payment_at_pickup;
      const group = [op, of, pap].filter((s): s is SubFieldState => Boolean(s));
      const resolvedCount = group.filter(
        (s) => s.state === "confirmed" || s.state === "not_required",
      ).length;
      const hasUnclear = group.some((s) => s.state === "unclear");

      if (
        resolvedCount >= 2 ||
        (of?.state === "confirmed" && (op?.state === "confirmed" || op?.state === "not_required"))
      ) {
        const parts = [
          `Online payment: ${!op || op.state === "missing" ? "To be confirmed" : op.value}`,
          `Fulfilment: ${!of || of.state === "missing" ? "To be confirmed" : of.value}`,
          `Payment at pickup: ${!pap || pap.state === "missing" ? "To be confirmed" : pap.value}`,
        ];
        return {
          checklistId: item.id,
          label: item.label,
          weight: item.weight,
          state: "confirmed",
          summary: parts.join(" · "),
          sourceLabel: of?.sourceLabel || op?.sourceLabel || "Request",
          evidencePointIds: evidenceIds,
          needsHumanReview: needsReview || Boolean(of?.needsHumanReview || op?.needsHumanReview),
          reviewStatus,
        };
      }
      if (resolvedCount === 1) {
        const chosen = group.find((s) => s.state === "confirmed" || s.state === "not_required")!;
        return {
          checklistId: item.id,
          label: item.label,
          weight: item.weight,
          state: "confirmed",
          summary: `${chosen.label}: ${chosen.value}`,
          sourceLabel: chosen.sourceLabel || "Request",
          evidencePointIds: evidenceIds,
          needsHumanReview: needsReview,
          reviewStatus,
        };
      }
      if (hasUnclear) {
        return {
          checklistId: item.id,
          label: item.label,
          weight: item.weight,
          state: "unclear",
          summary: relatedPoints[0]?.reason || "Needs clarification on payment and delivery",
          sourceLabel: relatedPoints[0]?.sourceLabel || "Request",
          evidencePointIds: evidenceIds,
          needsHumanReview: needsReview,
          reviewStatus,
        };
      }
      return {
        checklistId: item.id,
        label: item.label,
        weight: item.weight,
        state: "missing",
        summary: "Not stated by client",
        sourceLabel: "Checklist",
        evidencePointIds: [],
        needsHumanReview: false,
        reviewStatus: "pending",
      };
    }

    if (item.id === "content_provider") {
      const imgs = subFields.product_images;
      const txt = subFields.product_text;
      const imgOk = Boolean(imgs && (imgs.state === "confirmed" || imgs.state === "not_required"));
      const txtOk = Boolean(txt && (txt.state === "confirmed" || txt.state === "not_required"));

      if (imgOk && txtOk && imgs && txt) {
        return {
          checklistId: item.id,
          label: item.label,
          weight: item.weight,
          state: "confirmed",
          summary: `Images: ${imgs.value} · Text: ${txt.value}`,
          sourceLabel: imgs.sourceLabel || txt.sourceLabel || "Request",
          evidencePointIds: evidenceIds,
          needsHumanReview: needsReview,
          reviewStatus,
        };
      }
      if (imgOk || txtOk) {
        return {
          checklistId: item.id,
          label: item.label,
          weight: item.weight,
          state: "unclear",
          summary: `Images: ${imgOk && imgs ? imgs.value : "To be confirmed"} · Text: ${txtOk && txt ? txt.value : "To be confirmed"}`,
          sourceLabel: (imgOk ? imgs?.sourceLabel : txt?.sourceLabel) || "Request",
          evidencePointIds: evidenceIds,
          needsHumanReview: needsReview,
          reviewStatus,
          reason: imgOk
            ? "Product images confirmed, but product descriptions and text are still To be confirmed."
            : "Text confirmed, but product images are still To be confirmed.",
        };
      }
      if (imgs?.state === "unclear" || txt?.state === "unclear") {
        return {
          checklistId: item.id,
          label: item.label,
          weight: item.weight,
          state: "unclear",
          summary: relatedPoints[0]?.reason || "Content ownership unclear",
          sourceLabel: relatedPoints[0]?.sourceLabel || "Request",
          evidencePointIds: evidenceIds,
          needsHumanReview: needsReview,
          reviewStatus,
        };
      }
      return {
        checklistId: item.id,
        label: item.label,
        weight: item.weight,
        state: "missing",
        summary: "Not stated by client",
        sourceLabel: "Checklist",
        evidencePointIds: [],
        needsHumanReview: false,
        reviewStatus: "pending",
      };
    }

    const sfKey = item.id as SubFieldKey;
    const sf = subFields[sfKey];
    if (sf && (sf.state === "confirmed" || sf.state === "not_required")) {
      return {
        checklistId: item.id,
        label: item.label,
        weight: item.weight,
        state: sf.state,
        summary: sf.value,
        sourceLabel: sf.sourceLabel || "Request",
        evidencePointIds: evidenceIds,
        needsHumanReview: needsReview || Boolean(sf.needsHumanReview),
        reviewStatus,
      };
    }
    if (sf && sf.state === "unclear") {
      return {
        checklistId: item.id,
        label: item.label,
        weight: item.weight,
        state: "unclear",
        summary: sf.value || relatedPoints[0]?.reason || "Needs clarification",
        sourceLabel: sf.sourceLabel || relatedPoints[0]?.sourceLabel || "Request",
        evidencePointIds: evidenceIds,
        needsHumanReview: needsReview,
        reviewStatus,
        reason: relatedPoints[0]?.reason || sf.value,
      };
    }

    return {
      checklistId: item.id,
      label: item.label,
      weight: item.weight,
      state: "missing",
      summary: "Not stated by client",
      sourceLabel: "Checklist",
      evidencePointIds: [],
      needsHumanReview: false,
      reviewStatus: "pending",
    };
  });
}

export function buildQuoteSources(state: Pick<AgentState, "originalText" | "replies">): QuoteSource[] {
  return [
    { sourceId: "request", sourceLabel: "Request", text: state.originalText },
    ...state.replies.map((r) => ({
      sourceId: r.id,
      sourceLabel: r.label,
      text: r.text,
    })),
  ];
}

function getBriefFieldKeyForChecklist(checklistId: ChecklistId | null, pointId: string): string {
  if (!checklistId) return `point-${pointId}`;
  if (checklistId === "style_reference") return "style";
  return checklistId;
}

export interface ResolveUnclearInput {
  clarifiedValue: string;
  evidenceQuote: string;
  reason?: string;
  approve: boolean;
}

export interface ResolveUnclearResult {
  nextState: AgentState;
  resolved: boolean;
  feedback?: string;
}

/**
 * Handles edits and "Mark as reviewed" on an Unclear card.
 * Per K1: Approve, Save & approve, and Edit on an Unclear card NEVER promote it to Confirmed
 * and NEVER add unverified text to the brief. An Unclear card becomes Confirmed ONLY via
 * a verified client reply in updateFromReply.
 */
export function resolveUnclearPoint(
  state: AgentState,
  pointId: string,
  input: ResolveUnclearInput,
): ResolveUnclearResult {
  const target = state.points.find((p) => p.id === pointId);
  if (!target) {
    return { nextState: state, resolved: false, feedback: "Item not found." };
  }

  const originalText = target.originalText ?? target.text;
  const originalQuote = target.originalQuote ?? target.quote;
  const noteText = input.clarifiedValue.trim();
  const evidenceQuote = input.evidenceQuote.trim();
  const sources = buildQuoteSources(state);

  // Save draft: always allowed, stores text only as unverified note, never touches brief/status.
  if (!input.approve) {
    const nextPoints = state.points.map((p) =>
      p.id === pointId
        ? {
            ...p,
            kind: "unclear" as const,
            originalText,
            originalQuote,
            userNote: noteText || p.userNote,
            draftEvidenceQuote: evidenceQuote || undefined,
            reason: input.reason !== undefined ? input.reason : p.reason,
            clarificationFeedback: undefined,
          }
        : p,
    );
    return {
      nextState: { ...state, points: nextPoints },
      resolved: false,
    };
  }

  // "Save & approve" with an evidence quote must match verbatim in Request or a Client reply.
  const match = evidenceQuote ? verifyQuoteAcrossSources(evidenceQuote, sources) : null;
  if (!match) {
    const feedback =
      "This wording is not in the client's messages, so it can't be confirmed. Use the client's exact words, or paste their reply.";
    const nextPoints = state.points.map((p) =>
      p.id === pointId
        ? {
            ...p,
            kind: "unclear" as const,
            originalText,
            originalQuote,
            userNote: noteText || p.userNote,
            draftEvidenceQuote: evidenceQuote || undefined,
            reason: input.reason !== undefined ? input.reason : p.reason,
            clarificationFeedback: feedback,
          }
        : p,
    );
    return {
      nextState: { ...state, points: nextPoints },
      resolved: false,
      feedback,
    };
  }

  // Even when the quote matches verbatim, an Unclear card is NEVER promoted by approving;
  // it is only marked "Reviewed" and any user text is kept as an unverified note outside the brief.
  const nextPoints = state.points.map((p) =>
    p.id === pointId
      ? {
          ...p,
          kind: "unclear" as const,
          originalText,
          originalQuote,
          userNote: noteText || p.userNote,
          draftEvidenceQuote: match.matchedQuote !== originalQuote ? match.matchedQuote : undefined,
          reason: input.reason !== undefined ? input.reason : p.reason,
          clarificationFeedback: undefined,
          reviewStatus: "approved" as ReviewStatus,
        }
      : p,
  );

  const recalculated = recalculateState(state, { points: nextPoints });
  const step: AgentStep = {
    id: recalculated.steps.length + 1,
    tool: "reviewUnclear",
    summary: `Marked unclear item as Reviewed (stays Unclear and out of the brief until clarified by a client reply)`,
    detail: originalText,
    elapsedMs: 1,
    status: "ok",
  };

  return {
    nextState: {
      ...recalculated,
      steps: [...recalculated.steps, step],
    },
    resolved: false,
  };
}

const CHECKLIST_PLACEHOLDER_REGEX = /^(?:not\s+stated\s+by\s+client|to\s+be\s+confirmed|tbd|pending|unknown|unclear|-|\?|\s)*$/i;

export function isChecklistPlaceholderValue(value: string): boolean {
  return CHECKLIST_PLACEHOLDER_REGEX.test(value.trim());
}

export interface UpdateChecklistDecisionInput {
  action: "approve" | "edit" | "reject" | "reset";
  value?: string;
  evidenceQuote?: string;
}

export interface UpdateChecklistDecisionResult {
  nextState: AgentState;
  approved: boolean;
  needsValue?: boolean;
  needsQuote?: boolean;
  isVague?: boolean;
  feedback?: string;
}

/**
 * Single dynamic handler for Missing / checklist decisions.
 * Per K3: A Missing card becomes Confirmed ONLY when the user adds a quote found
 * verbatim in the request or a client reply AND the quote is not vague words only.
 */
export function updateChecklistDecision(
  state: AgentState,
  checklistId: ChecklistId,
  input: UpdateChecklistDecisionInput,
): UpdateChecklistDecisionResult {
  const existingDecision = state.decisions.find((d) => d.checklistId === checklistId);
  if (!existingDecision) {
    return { nextState: state, approved: false, feedback: "Checklist decision not found." };
  }

  const nextApprovals: Partial<Record<ChecklistId, ChecklistApprovalRecord>> = {
    ...(state.checklistApprovals ?? {}),
  };
  const nextDismissed = new Set<ChecklistId>(state.dismissedChecklistIds ?? []);
  const briefFieldKey = getBriefFieldKeyForChecklist(checklistId, checklistId);
  const changedFieldKeys = Array.from(new Set([checklistId, briefFieldKey]));

  if (input.action === "reject") {
    delete nextApprovals[checklistId];
    nextDismissed.add(checklistId);
    const recalculated = recalculateState(state, {
      checklistApprovals: nextApprovals,
      dismissedChecklistIds: Array.from(nextDismissed),
      changedFieldKeys,
    });
    const step: AgentStep = {
      id: recalculated.steps.length + 1,
      tool: "updateChecklistDecision",
      summary: `Dismissed checklist item "${existingDecision.label}" (not confirmed)`,
      elapsedMs: 1,
      status: "ok",
    };
    return {
      nextState: { ...recalculated, steps: [...recalculated.steps, step] },
      approved: false,
    };
  }

  if (input.action === "reset") {
    delete nextApprovals[checklistId];
    nextDismissed.delete(checklistId);
    const recalculated = recalculateState(state, {
      checklistApprovals: nextApprovals,
      dismissedChecklistIds: Array.from(nextDismissed),
      changedFieldKeys,
    });
    return {
      nextState: recalculated,
      approved: false,
    };
  }

  // approve or edit -> require a concrete value AND a verbatim non-vague quote
  const candidateValue = (input.value !== undefined ? input.value : existingDecision.summary).trim();
  if (isChecklistPlaceholderValue(candidateValue)) {
    return {
      nextState: state,
      approved: false,
      needsValue: true,
      feedback: "Enter a confirmed value before confirming this decision.",
    };
  }

  const evidenceQuote = (input.evidenceQuote ?? "").trim();
  const sources = buildQuoteSources(state);
  const match = evidenceQuote ? verifyQuoteAcrossSources(evidenceQuote, sources) : null;
  if (!match) {
    return {
      nextState: state,
      approved: false,
      needsQuote: true,
      feedback:
        "This wording is not in the client's messages, so it can't be confirmed. Use the client's exact words, or paste their reply.",
    };
  }

  const vagueCheck = isVagueOnlyQuote(match.matchedQuote);
  if (vagueCheck.isVagueOnly) {
    return {
      nextState: state,
      approved: false,
      isVague: true,
      feedback: "This wording is too vague to confirm. Ask the client for specifics.",
    };
  }

  const cleanValue = sanitizeConfirmedTitle(candidateValue);
  const isNotRequired = /^not\s*(?:required|needed|applicable)$/i.test(cleanValue);
  nextApprovals[checklistId] = {
    checklistId,
    value: cleanValue,
    state: isNotRequired ? "not_required" : "confirmed",
    sourceLabel: match.sourceLabel,
    reviewStatus: "approved",
    updatedAt: Date.now(),
  };
  nextDismissed.delete(checklistId);

  const recalculated = recalculateState(state, {
    checklistApprovals: nextApprovals,
    dismissedChecklistIds: Array.from(nextDismissed),
    changedFieldKeys,
  });

  const step: AgentStep = {
    id: recalculated.steps.length + 1,
    tool: "approveChecklistDecision",
    summary: `Confirmed "${existingDecision.label}": ${cleanValue} (${match.sourceLabel} verified) · Readiness now ${recalculated.readiness.score}/100`,
    elapsedMs: 1,
    status: "ok",
  };

  return {
    nextState: {
      ...recalculated,
      steps: [...recalculated.steps, step],
    },
    approved: true,
  };
}

export function recalculateState(state: AgentState, overrides?: Partial<AgentState>): AgentState {
  const merged = { ...state, ...overrides };
  const category: ProjectCategory = merged.category ?? "website";
  const checklistApprovals = merged.checklistApprovals ?? {};
  const dismissedChecklistIds = merged.dismissedChecklistIds ?? [];

  const rebuiltSubFields: Partial<Record<SubFieldKey, SubFieldState>> = overrides?.subFields
    ? { ...overrides.subFields }
    : syncSubFieldsFromPoints(createInitialSubFields(category), merged.points, category);

  // Preserve reply-sourced subFields ONLY when not overridden by a newer user-verified clarification
  if (!overrides?.subFields) {
    (Object.keys(state.subFields) as SubFieldKey[]).forEach((k) => {
      const prevSub = state.subFields[k];
      const rebuiltSub = rebuiltSubFields[k];
      if (!prevSub || !rebuiltSub || !prevSub.updatedAtReply) return;
      const userOverrode =
        rebuiltSub.state === "confirmed" &&
        merged.points.some(
          (p) =>
            p.clarifiedByUser &&
            p.kind !== "unclear" &&
            p.quoteVerified &&
            p.reviewStatus !== "rejected" &&
            p.checklistId === prevSub.checklistId &&
            (p.clarifiedValue || p.text) === rebuiltSub.value,
        );
      if (!userOverrode) {
        rebuiltSubFields[k] = prevSub;
      }
    });
  }

  // Propagate approved single-subField checklist decisions dynamically into subFields
  (Object.keys(checklistApprovals) as ChecklistId[]).forEach((cid) => {
    const approval = checklistApprovals[cid];
    if (!approval || approval.reviewStatus !== "approved" || !approval.value.trim()) return;
    const matchingKeys = (Object.keys(rebuiltSubFields) as SubFieldKey[]).filter(
      (k) => rebuiltSubFields[k]?.checklistId === cid,
    );
    if (matchingKeys.length === 1) {
      const key = matchingKeys[0];
      const existing = rebuiltSubFields[key];
      if (existing) {
        rebuiltSubFields[key] = {
          ...existing,
          state: approval.state,
          value: approval.value.trim(),
          sourceLabel: approval.sourceLabel,
          sourceId: "checklist-approved",
          quoteVerified: false,
          needsHumanReview: false,
        };
      }
    }
  });

  const sources = buildQuoteSources({ originalText: merged.originalText, replies: merged.replies });
  const issues =
    overrides?.issues !== undefined
      ? overrides.issues
      : detectDeterministicIssues(category, sources, merged.points, rebuiltSubFields, merged.issues ?? []);
  const blockedIds = getOpenContradictionChecklistIds(issues);

  const decisions = buildDecisionsFromState(
    merged.points,
    rebuiltSubFields,
    checklistApprovals,
    dismissedChecklistIds,
    category,
    blockedIds,
  );
  const dismissedSet = new Set(dismissedChecklistIds);
  const syncedDecisions = decisions.map((d) =>
    d.state === "missing" && dismissedSet.has(d.checklistId)
      ? { ...d, reviewStatus: "rejected" as ReviewStatus }
      : d,
  );
  const questions = rankQuestions(syncedDecisions, category, issues);
  const readiness = calculateReadiness(syncedDecisions, category, issues);
  const deliverables = generateDeliverables(merged.points, state.deliverables, blockedIds);
  const assumptions = buildAssumptionGuard(merged.originalText, merged.points, rebuiltSubFields, category);
  const generated = generateBrief(
    merged.projectType,
    merged.points,
    rebuiltSubFields,
    checklistApprovals,
    category,
    blockedIds,
  );
  const syncedBriefText = syncMarkdownBrief(
    merged.briefText,
    state.briefFields,
    generated.fields,
    state.points,
    merged.points,
    generated.text,
    merged.briefEdited,
    blockedIds,
  );

  return {
    ...merged,
    category,
    checklistApprovals,
    dismissedChecklistIds,
    subFields: rebuiltSubFields,
    decisions: syncedDecisions,
    questions,
    readiness,
    deliverables: overrides?.deliverables ?? deliverables,
    assumptions,
    briefFields: generated.fields,
    briefText: syncedBriefText,
    issues,
  };
}

/**
 * Resolves a contradiction, tension, dependency, or changed_decision issue via human action.
 * Updates underlying state, brief, readiness, ranked questions, deliverables, and history.
 */
export function resolveProjectIssue(
  state: AgentState,
  issueId: string,
  action: IssueResolution["choice"],
  customValue?: string,
): AgentState {
  const issues = state.issues ?? [];
  const target = issues.find((i) => i.id === issueId);
  if (!target) return state;

  const now = Date.now();
  const nextApprovals: Partial<Record<ChecklistId, ChecklistApprovalRecord>> = {
    ...(state.checklistApprovals ?? {}),
  };
  let nextPoints = [...state.points];
  const nextSubFields: Partial<Record<SubFieldKey, SubFieldState>> = { ...state.subFields };
  let resolvedValue: string | undefined;
  let nextHistory = state.historyEvents ?? [];

  const targetCid = target.targetChecklistId ?? target.involvedDecisionIds[0];
  const targetSf = target.targetSubField;

  if (action === "keep_a" || action === "keep_b" || action === "custom" || action === "approve_change" || action === "confirm_prerequisite") {
    resolvedValue =
      action === "keep_a"
        ? target.valueA || target.labelA
        : action === "keep_b"
          ? target.valueB || target.labelB
          : action === "approve_change"
            ? target.proposedValue
            : action === "confirm_prerequisite"
              ? customValue?.trim() || "Confirmed prerequisite"
              : customValue?.trim();

    if (resolvedValue && targetCid) {
      const evQuote =
        action === "keep_b"
          ? target.evidenceQuotes[1]?.quote || target.evidenceQuotes[0]?.quote
          : action === "approve_change"
            ? target.evidenceQuotes[target.evidenceQuotes.length - 1]?.quote
            : target.evidenceQuotes[0]?.quote;
      const sourceLabel =
        action === "approve_change"
          ? target.evidenceQuotes[target.evidenceQuotes.length - 1]?.sourceLabel || "Client reply"
          : "Human decision";

      // Clear conflict wording on points belonging to this checklist item when human chooses a resolution
      if (target.type === "contradiction") {
        nextPoints = nextPoints.map((p) => {
          if (p.checklistId !== targetCid || !p.reason || !/\b(conflict|contradict)/i.test(p.reason)) {
            return p;
          }
          if (action === "keep_a" && target.valueA && p.quote.toLowerCase().includes("separate")) {
            return { ...p, reviewStatus: "rejected" as ReviewStatus };
          }
          if (action === "keep_b" && p.quote.toLowerCase().includes("one-page")) {
            return { ...p, reviewStatus: "rejected" as ReviewStatus };
          }
          return { ...p, reviewStatus: "approved" as ReviewStatus, reason: undefined };
        });
      }

      const isNotReq = /^not\s*(?:required|needed|applicable)$/i.test(resolvedValue);
      nextApprovals[targetCid] = {
        checklistId: targetCid,
        value: resolvedValue,
        state: isNotReq ? "not_required" : "confirmed",
        sourceLabel,
        reviewStatus: "approved",
        updatedAt: now,
      };

      if (targetSf && nextSubFields[targetSf]) {
        nextSubFields[targetSf] = {
          ...nextSubFields[targetSf]!,
          state: isNotReq ? "not_required" : "confirmed",
          value: resolvedValue,
          quote: evQuote,
          sourceLabel,
          sourceId: action === "approve_change" ? `reply-${target.replyNumber ?? 1}` : "human-resolution",
          quoteVerified: Boolean(evQuote),
          needsHumanReview: false,
        };
      }
    }
  } else if (action === "mark_not_required" && targetCid) {
    resolvedValue = "Not required";
    nextApprovals[targetCid] = {
      checklistId: targetCid,
      value: "Not required",
      state: "not_required",
      sourceLabel: "Human decision",
      reviewStatus: "approved",
      updatedAt: now,
    };
    if (targetSf && nextSubFields[targetSf]) {
      nextSubFields[targetSf] = {
        ...nextSubFields[targetSf]!,
        state: "not_required",
        value: "Not required",
        sourceLabel: "Human decision",
        needsHumanReview: false,
      };
    }
  } else if (action === "keep_previous") {
    resolvedValue = target.previousValue;
  } else if (action === "clarify_with_client") {
    resolvedValue = "Added to clarification questions";
  } else if (action === "dismiss") {
    resolvedValue = "Dismissed by reviewer";
  }

  const nextIssues: ProjectIssue[] = issues.map((issue) =>
    issue.id === issueId
      ? {
          ...issue,
          status: action === "clarify_with_client" ? "open" : "resolved",
          resolution: {
            choice: action,
            resolvedValue,
            decidedBy: "human",
            resolvedAt: now,
          },
        }
      : issue,
  );

  const isDecisionChange = target.type === "changed_decision" && action === "approve_change";
  const conflictOldValue =
    target.labelA && target.labelB
      ? `Conflict: ${target.labelA} vs ${target.labelB}`
      : target.previousValue ?? target.plainLanguageExplanation;
  const rawNewValue = resolvedValue ?? action;
  const safeOldValue = isDecisionChange
    ? (target.previousValue ?? target.labelA ?? target.plainLanguageExplanation)
    : conflictOldValue === rawNewValue
      ? `Conflict: ${target.plainLanguageExplanation}`
      : conflictOldValue;

  nextHistory = appendHistoryEvent(
    nextHistory,
    isDecisionChange ? "decision_changed" : "conflict_resolved",
    {
      decisionId: targetCid ?? null,
      oldValue: safeOldValue,
      newValue: rawNewValue,
      sourceQuote: target.evidenceQuotes[0]?.quote ?? null,
      sourceLabel: "Human reviewer",
    },
  );

  // Recalculate deterministic tensions/dependencies from the chosen value so stale issues clear
  const sources = buildQuoteSources({ originalText: state.originalText, replies: state.replies });
  const recalculatedIssues = detectDeterministicIssues(
    state.category ?? "website",
    sources,
    nextPoints,
    nextSubFields,
    nextIssues,
  ).filter((issue) => {
    if (
      issue.status === "open" &&
      (issue.type === "tension" || issue.type === "dependency") &&
      target.id === "det-web-onepage-vs-multipage" &&
      action === "keep_a" &&
      issue.evidenceQuotes.some((q) => /separate\s+pages?/i.test(q.quote))
    ) {
      return false;
    }
    return true;
  });

  const recalculated = recalculateState(state, {
    points: nextPoints,
    subFields: nextSubFields,
    checklistApprovals: nextApprovals,
    issues: recalculatedIssues,
    historyEvents: nextHistory,
    changedFieldKeys: targetCid ? [targetCid, getBriefFieldKeyForChecklist(targetCid, targetCid)] : [],
    briefEdited: false,
  });

  const step: AgentStep = {
    id: recalculated.steps.length + 1,
    tool: "resolveIssue",
    summary: `Issue resolved (${action.replace(/_/g, " ")}) · Readiness now ${recalculated.readiness.score}/100 (${recalculated.readiness.verdict})`,
    detail: resolvedValue || target.plainLanguageExplanation,
    elapsedMs: 1,
    status: "ok",
  };

  return {
    ...recalculated,
    steps: [...recalculated.steps, step],
  };
}

export interface RunAnalysisOptions {
  simulateFailure?: boolean;
  skipCache?: boolean;
  savedExtraction?: RawExtractionResult;
  savedConflicts?: RawConflictSuggestion[];
  category?: ProjectCategory;
}

/**
 * Runs deterministic validation, optional single batched quote correction (live only),
 * ranking, readiness scoring, assumption guard, and brief generation from an extraction.
 */
async function buildAnalysisFromExtraction(
  text: string,
  category: ProjectCategory,
  rawExtraction: RawExtractionResult,
  dataSource: "live" | "saved",
  rawInjectionMatches: string[],
  steps: AgentStep[],
  pushStep: (step: Omit<AgentStep, "id">) => AgentStep,
  totalStart: number,
  options: {
    allowQuoteCorrection: boolean;
    simulateFailure?: boolean;
    detectionConfidence?: "high" | "medium" | "low";
    detectionSignals?: string[];
    detectionReason?: string;
    detectionMixed?: boolean;
    savedConflicts?: RawConflictSuggestion[];
    partialResult?: boolean;
    partialWarning?: string;
    failedChunks?: string[];
  },
): Promise<AgentState> {
  const detectedProjectType = CATEGORY_LABELS[category];
  const proposedPoints: Point[] = rawExtraction.points.map((rp, idx) => ({
    id: rp.id || `p-${idx + 1}`,
    kind: rp.kind === "requirement" || rp.kind === "context_fact" || rp.kind === "unclear" ? rp.kind : "unclear",
    text: String(rp.text || "").trim(),
    quote: String(rp.quote || "").trim(),
    checklistId: normalizeChecklistId(rp.checklistId, category),
    reason: rp.reason ? String(rp.reason).trim() : undefined,
    vagueTerms: Array.isArray(rp.vagueTerms) ? rp.vagueTerms.map(String) : [],
    sourceLabel: "Request",
    sourceId: "request",
    quoteVerified: false,
    quoteSpan: null,
    needsHumanReview: false,
    reviewStatus: "pending",
  }));

  const extraVagueTerms = proposedPoints.flatMap((p) => p.vagueTerms);
  const vagueHighlights = findVagueHighlights(text, extraVagueTerms);

  const reqCount = proposedPoints.filter((p) => p.kind === "requirement").length;
  const ctxCount = proposedPoints.filter((p) => p.kind === "context_fact").length;
  const uncCount = proposedPoints.filter((p) => p.kind === "unclear").length;

  pushStep({
    tool: "extractPoints",
    summary:
      dataSource === "saved"
        ? `Loaded saved extraction: ${reqCount} confirmed requirements + ${ctxCount} context facts; ${uncCount} unclear items, ${vagueHighlights.length} vague terms`
        : `Extracted ${reqCount} confirmed requirements + ${ctxCount} context facts; ${uncCount} unclear items, ${vagueHighlights.length} vague terms`,
    detail:
      dataSource === "saved"
        ? "Saved result from an earlier live run, not generated now."
        : undefined,
    elapsedMs: 1,
    status: "ok",
  });

  // Tool 4: validateEvidence (code)
  const t4 = performance.now();
  const validation = validateEvidence(proposedPoints, text, "request");
  const injectionDetected = rawInjectionMatches.length > 0 || validation.rejectedInjectionCount > 0;
  let correctedSpans = 0;
  let downgradedSpans = 0;

  const ignoredPhraseCount = rawInjectionMatches.length || validation.rejectedInjectionCount;
  if (ignoredPhraseCount > 0) {
    pushStep({
      tool: "injectionGuard",
      summary: `Instruction-like text ignored (${ignoredPhraseCount} phrase(s))`,
      elapsedMs: 1,
      status: "ok",
    });
  }

  pushStep({
    tool: "validateEvidence",
    summary: `Evidence validation: ${validation.matchedCount} of ${validation.totalCount} spans matched`,
    elapsedMs: Math.max(1, Math.round(performance.now() - t4)),
    status: validation.failedPoints.length === 0 ? "ok" : "warn",
  });

  let finalPoints = validation.points;

  // Tool 5: correctQuotes (ONLY if at least one quote failed, all failed points in ONE single call)
  if (validation.failedPoints.length > 0 && options.allowQuoteCorrection) {
    const t5 = performance.now();
    const failedCount = validation.failedPoints.length;
    try {
      const corrections = await correctQuotesWithGemini(
        validation.failedPoints.map((fp) => ({ id: fp.id, text: fp.text, quote: fp.quote })),
        text,
        Boolean(options.simulateFailure),
      );
      const correctionMap = new Map(corrections.map((c) => [c.id, c.quote]));

      finalPoints = finalPoints.map((pt) => {
        if (pt.quoteVerified) return pt;
        const candidate = correctionMap.get(pt.id) ?? "";
        if (candidate && !isPointInjectionLike({ text: pt.text, quote: candidate })) {
          const span = verifyQuoteSpan(candidate, text, "request");
          if (span) {
            correctedSpans += 1;
            return {
              ...pt,
              quote: candidate,
              quoteVerified: true,
              quoteSpan: span,
              correctionAttempted: true,
            };
          }
        }
        // Still failed -> downgrade to Unclear, NEVER Confirmed, NEVER relabelled Missing
        downgradedSpans += 1;
        return {
          ...pt,
          originalKind: pt.kind,
          kind: "unclear",
          quoteVerified: false,
          quoteSpan: null,
          needsHumanReview: true,
          correctionAttempted: true,
          reason: "Quote could not be verified in the source text",
        };
      });

      const details: string[] = [];
      if (correctedSpans > 0) details.push(`${correctedSpans} repaired`);
      if (downgradedSpans > 0) details.push(`${downgradedSpans} downgraded to Unclear, flagged for review`);

      pushStep({
        tool: "correctQuotes",
        summary: `${failedCount} quote${failedCount === 1 ? "" : "s"} not matched → single batched correction attempted → ${details.join(", ")}`,
        elapsedMs: Math.max(1, Math.round(performance.now() - t5)),
        status: downgradedSpans > 0 ? "warn" : "ok",
      });
    } catch (err) {
      const is429 = err instanceof GeminiServiceError && (err.status === 429 || err.code === "RATE_LIMIT");
      const detail = err instanceof Error ? err.message : undefined;
      finalPoints = finalPoints.map((pt) => {
        if (pt.quoteVerified) return pt;
        downgradedSpans += 1;
        return {
          ...pt,
          originalKind: pt.kind,
          kind: "unclear",
          quoteVerified: false,
          quoteSpan: null,
          needsHumanReview: true,
          correctionAttempted: true,
          reason: "Quote could not be verified in the source text",
        };
      });
      pushStep({
        tool: "correctQuotes",
        summary: is429
          ? `${failedCount} quote${failedCount === 1 ? "" : "s"} not matched → rate limit (429) on quote repair → downgraded to Unclear`
          : `${failedCount} quote${failedCount === 1 ? "" : "s"} not matched → correction unavailable → downgraded to Unclear, flagged for review`,
        detail,
        elapsedMs: Math.max(1, Math.round(performance.now() - t5)),
        status: "warn",
      });
    }
  } else if (validation.failedPoints.length > 0 && !options.allowQuoteCorrection) {
    finalPoints = finalPoints.map((pt) => {
      if (pt.quoteVerified) return pt;
      downgradedSpans += 1;
      return {
        ...pt,
        originalKind: pt.kind,
        kind: "unclear",
        quoteVerified: false,
        quoteSpan: null,
        needsHumanReview: true,
        correctionAttempted: false,
        reason: "Quote could not be verified in the source text",
      };
    });
  }

  // J1: Deterministic vague-only check — vague terms must NEVER be Confirmed.
  finalPoints = downgradeVagueOnlyPoints(finalPoints);

  // Tool 6: detectConflictsAndDependencies (deterministic rules + optional verified AI suggestions)
  const t6 = performance.now();
  const subFields = syncSubFieldsFromPoints(createInitialSubFields(category), finalPoints, category);
  const sources: QuoteSource[] = [{ sourceId: "request", sourceLabel: "Request", text }];
  let issues = detectDeterministicIssues(category, sources, finalPoints, subFields, []);
  let aiRejected = 0;
  let conflictCheckNotice: string | undefined;

  if (options.savedConflicts && options.savedConflicts.length > 0) {
    const verifiedAi = verifyAiConflictSuggestions(options.savedConflicts, sources, category, issues);
    issues = [...issues, ...verifiedAi.accepted];
    aiRejected = verifiedAi.rejectedCount;
  } else if (dataSource === "live" && options.allowQuoteCorrection && !options.simulateFailure) {
    try {
      const aiRes = await detectConflictsWithGemini(text, [], Boolean(options.simulateFailure), category);
      const verifiedAi = verifyAiConflictSuggestions(aiRes.suggestions, sources, category, issues);
      issues = [...issues, ...verifiedAi.accepted];
      aiRejected = verifiedAi.rejectedCount;
    } catch (err) {
      // Deterministic rules remain authoritative when Gemini conflict detection is unavailable.
      conflictCheckNotice = AI_CONFLICT_CHECK_SKIPPED_MESSAGE;
      const errDetail = err instanceof Error ? err.message : AI_CONFLICT_CHECK_SKIPPED_MESSAGE;
      pushStep({
        tool: "detectConflicts",
        summary: AI_CONFLICT_CHECK_SKIPPED_MESSAGE,
        detail: errDetail,
        elapsedMs: Math.max(1, Math.round(performance.now() - t6)),
        status: "warn",
      });
    }
  } else if (dataSource === "live") {
    conflictCheckNotice = AI_CONFLICT_CHECK_SKIPPED_MESSAGE;
    pushStep({
      tool: "detectConflicts",
      summary: AI_CONFLICT_CHECK_SKIPPED_MESSAGE,
      elapsedMs: Math.max(1, Math.round(performance.now() - t6)),
      status: "warn",
    });
  }

  const openContradictions = issues.filter((i) => i.status === "open" && i.type === "contradiction").length;
  const openDeps = issues.filter((i) => i.status === "open" && i.type === "dependency").length;
  if (issues.length > 0 || aiRejected > 0) {
    pushStep({
      tool: "detectConflicts",
      summary: `Conflicts & dependencies: ${openContradictions} contradiction(s), ${openDeps} dependency check(s)${aiRejected > 0 ? `, ${aiRejected} unverified AI pair(s) rejected` : ""}`,
      elapsedMs: Math.max(1, Math.round(performance.now() - t6)),
      status: openContradictions > 0 ? "warn" : "ok",
    });
  }

  const blockedIds = getOpenContradictionChecklistIds(issues);
  const decisions = buildDecisionsFromState(finalPoints, subFields, {}, [], category, blockedIds);
  const missingCount = decisions.filter((d) => d.state === "missing").length;
  const questions = rankQuestions(decisions, category, issues);
  const readiness = calculateReadiness(decisions, category, issues);
  const assumptions = buildAssumptionGuard(text, finalPoints, subFields, category);

  pushStep({
    tool: "rankQuestions",
    summary: `Potential missing decisions: ${missingCount} · Questions ranked: ${questions.length}`,
    elapsedMs: Math.max(1, Math.round(performance.now() - t6)),
    status: "ok",
  });

  // Tool 7: generateBrief (code)
  const t7 = performance.now();
  const { text: briefText, fields: briefFields } = generateBrief(
    detectedProjectType,
    finalPoints,
    subFields,
    {},
    category,
    blockedIds,
  );
  const deliverables = generateDeliverables(finalPoints, [], blockedIds);

  pushStep({
    tool: "generateBrief",
    summary: `Brief built from confirmed points only · Readiness ${readiness.score}/100 (${readiness.verdict})`,
    elapsedMs: Math.max(1, Math.round(performance.now() - t7)),
    status: "ok",
  });

  const matchedFinal = finalPoints.filter((p) => p.quoteVerified).length;
  const initialHistory: ProjectHistoryEvent[] = [];
  for (const issue of issues) {
    if (issue.type === "contradiction" || issue.type === "tension") {
      initialHistory.push({
        eventType: "conflict_detected",
        decisionId: issue.involvedDecisionIds[0] ?? null,
        oldValue: issue.evidenceQuotes[0]?.quote ?? null,
        newValue: issue.evidenceQuotes[1]?.quote ?? issue.plainLanguageExplanation,
        sourceQuote: issue.evidenceQuotes[0]?.quote ?? null,
        sourceLabel: issue.origin === "ai_suggested" ? "AI-suggested – Review required" : "Deterministic check",
        createdAt: new Date().toISOString(),
      });
    }
  }

  return {
    status: "complete",
    category,
    detectionConfidence: options.detectionConfidence,
    detectionSignals: options.detectionSignals,
    detectionReason: options.detectionReason,
    detectionMixed: options.detectionMixed,
    projectType: detectedProjectType,
    originalText: text,
    points: finalPoints,
    decisions,
    subFields,
    questions,
    readiness,
    assumptions,
    steps,
    verification: {
      totalSpans: finalPoints.length,
      matchedSpans: matchedFinal,
      failedSpans: finalPoints.length - matchedFinal,
      correctedSpans,
      downgradedSpans,
    },
    vagueHighlights,
    injectionDetected,
    injectionMatches: rawInjectionMatches,
    fallbackMode: false,
    dataSource,
    briefText,
    briefEdited: false,
    briefFields,
    changedFieldKeys: [],
    deliverables,
    replies: [],
    latestChanges: [],
    totalElapsedMs: Math.max(1, Math.round(performance.now() - totalStart)),
    issues,
    conflictCheckNotice,
    historyEvents: initialHistory,
    ...(options.partialResult
      ? {
          partialResult: true,
          partialWarning: options.partialWarning,
          failedChunks: options.failedChunks,
        }
      : {}),
  };
}

/**
 * Runs a saved sample extraction through the exact same validation, ranking, and brief logic with zero AI calls.
 */
export async function runAnalysisFromSavedExtraction(
  rawText: string,
  savedExtraction: RawExtractionResult,
  callbacks: OrchestratorCallbacks = {},
  category?: ProjectCategory,
  savedConflicts?: RawConflictSuggestion[],
): Promise<AgentState> {
  return runAnalysis(
    rawText,
    { savedExtraction, savedConflicts, skipCache: true, category },
    callbacks,
  );
}

/**
 * Main Agent Orchestrator: Plan -> Act -> Observe -> Validate -> Decide -> Update
 */
export async function runAnalysis(
  rawText: string,
  options: RunAnalysisOptions = {},
  callbacks: OrchestratorCallbacks = {},
): Promise<AgentState> {
  const totalStart = performance.now();
  const text = rawText.trim();
  const baseNorm = normalise(text);
  const steps: AgentStep[] = [];

  const pushStep = (step: Omit<AgentStep, "id">) => {
    const entry: AgentStep = { ...step, id: steps.length + 1 };
    steps.push(entry);
    callbacks.onStep?.(entry);
    return entry;
  };

  // Reuse cached live result for the exact same normalised request text and category (no API call)
  if (!options.simulateFailure && !options.skipCache && !options.savedExtraction && options.category) {
    const cached = analysisCache.get(`${options.category}:${baseNorm}`);
    if (cached) {
      const reusedSteps: AgentStep[] = cached.steps.map((s, idx) => ({ ...s, id: idx + 1 }));
      const cacheStep: AgentStep = {
        id: reusedSteps.length + 1,
        tool: "cache",
        summary: "Result reused, no new AI call",
        detail: "Matched an earlier analysis in this session using normalised request text.",
        elapsedMs: 1,
        status: "ok",
      };
      const allSteps = [...reusedSteps, cacheStep];
      allSteps.forEach((s) => callbacks.onStep?.(s));
      return {
        ...cached,
        dataSource: "cache",
        steps: allSteps,
        totalElapsedMs: 1,
      };
    }
  }

  // Tool 1: checkInput + detectProjectType (deterministic rules + contextual intent, zero AI calls)
  // NOTE: Neither checkInput nor detectProjectType ever alters `text` used for extraction/quote validation.
  const t1 = performance.now();
  const inputCheck = checkInput(text);
  if (!inputCheck.ok) {
    const dt1 = Math.max(1, Math.round(performance.now() - t1));
    pushStep({
      tool: "detectProjectType",
      summary: `Input check stopped pipeline (${inputCheck.kind})`,
      detail: inputCheck.message,
      elapsedMs: dt1,
      status: "stopped",
    });

    return {
      status: "unsupported",
      unsupportedMessage: inputCheck.message,
      projectType: "Incomplete",
      originalText: text,
      points: [],
      decisions: [],
      subFields: createInitialSubFields(),
      questions: [],
      readiness: {
        score: 0,
        verdict: "Not ready: clarify first",
        reasons: [inputCheck.message],
        resolvedWeight: 0,
        totalWeight: 0,
      },
      assumptions: [],
      steps,
      verification: { totalSpans: 0, matchedSpans: 0, failedSpans: 0, correctedSpans: 0, downgradedSpans: 0 },
      vagueHighlights: [],
      injectionDetected: false,
      injectionMatches: [],
      fallbackMode: false,
      briefText: "",
      briefEdited: false,
      briefFields: [],
      changedFieldKeys: [],
      deliverables: [],
      replies: [],
      latestChanges: [],
      totalElapsedMs: Math.max(1, Math.round(performance.now() - totalStart)),
    };
  }

  const detected = detectProjectType(text);
  const dt1 = Math.max(1, Math.round(performance.now() - t1));

  // If no explicit category override is provided, gate on ambiguous / unsupported
  let activeCategory: ProjectCategory;
  if (options.category) {
    activeCategory = options.category;
  } else if (detected.decision === "ambiguous") {
    const label = detected.mixed ? "Ambiguous (mixed project)" : "Ambiguous";
    pushStep({
      tool: "detectProjectType",
      summary: `Project type: ambiguous (${detected.confidence} confidence) — waiting for user choice`,
      detail: detected.reason,
      elapsedMs: dt1,
      status: "stopped",
    });

    return {
      status: "ambiguous",
      unsupportedMessage: detected.reason,
      detectionConfidence: detected.confidence,
      detectionSignals: detected.signals,
      detectionReason: detected.reason,
      detectionMixed: detected.mixed,
      unsupportedKind: detected.unsupportedKind,
      projectType: label,
      originalText: text,
      points: [],
      decisions: [],
      subFields: {},
      questions: [],
      readiness: {
        score: 0,
        verdict: "Not ready: clarify first",
        reasons: [detected.reason],
        resolvedWeight: 0,
        totalWeight: 0,
      },
      assumptions: [],
      steps,
      verification: { totalSpans: 0, matchedSpans: 0, failedSpans: 0, correctedSpans: 0, downgradedSpans: 0 },
      vagueHighlights: [],
      injectionDetected: false,
      injectionMatches: [],
      fallbackMode: false,
      briefText: "",
      briefEdited: false,
      briefFields: [],
      changedFieldKeys: [],
      deliverables: [],
      replies: [],
      latestChanges: [],
      totalElapsedMs: Math.max(1, Math.round(performance.now() - totalStart)),
    };
  } else if (detected.decision === "unsupported") {
    const label = detected.unsupportedKind || "Unsupported";
    pushStep({
      tool: "detectProjectType",
      summary: `Project type: unsupported (${detected.unsupportedKind ?? "other"}) — pipeline stopped`,
      detail: detected.reason,
      elapsedMs: dt1,
      status: "stopped",
    });

    return {
      status: "unsupported",
      unsupportedMessage: detected.reason,
      unsupportedKind: detected.unsupportedKind,
      detectionConfidence: detected.confidence,
      detectionSignals: detected.signals,
      detectionReason: detected.reason,
      projectType: label,
      originalText: text,
      points: [],
      decisions: [],
      subFields: {},
      questions: [],
      readiness: {
        score: 0,
        verdict: "Not ready: clarify first",
        reasons: [detected.reason],
        resolvedWeight: 0,
        totalWeight: 0,
      },
      assumptions: [],
      steps,
      verification: { totalSpans: 0, matchedSpans: 0, failedSpans: 0, correctedSpans: 0, downgradedSpans: 0 },
      vagueHighlights: [],
      injectionDetected: false,
      injectionMatches: [],
      fallbackMode: false,
      briefText: "",
      briefEdited: false,
      briefFields: [],
      changedFieldKeys: [],
      deliverables: [],
      replies: [],
      latestChanges: [],
      totalElapsedMs: Math.max(1, Math.round(performance.now() - totalStart)),
    };
  } else {
    activeCategory = detected.decision;
  }

  const cacheKey = `${activeCategory}:${baseNorm}`;
  if (!options.simulateFailure && !options.skipCache && !options.savedExtraction) {
    const cached = analysisCache.get(cacheKey);
    if (cached) {
      const reusedSteps: AgentStep[] = cached.steps.map((s, idx) => ({ ...s, id: idx + 1 }));
      const cacheStep: AgentStep = {
        id: reusedSteps.length + 1,
        tool: "cache",
        summary: "Result reused, no new AI call",
        detail: "Matched an earlier analysis in this session using normalised request text.",
        elapsedMs: 1,
        status: "ok",
      };
      const allSteps = [...reusedSteps, cacheStep];
      allSteps.forEach((s) => callbacks.onStep?.(s));
      return {
        ...cached,
        dataSource: "cache",
        steps: allSteps,
        totalElapsedMs: 1,
      };
    }
  }

  const categoryLabel = CATEGORY_LABELS[activeCategory];
  pushStep({
    tool: "detectProjectType",
    summary: options.category
      ? `Project type selected by user: ${categoryLabel}`
      : `Project type: ${categoryLabel} (${detected.confidence} confidence, score ${detected.score})`,
    detail: detected.signals.length > 0 ? detected.signals.join("; ") : undefined,
    elapsedMs: dt1,
    status: "ok",
  });

  // Check injection patterns in raw request silently
  const rawInjectionMatches = detectInjectionMatches(text);

  // Tool 2: retrieveChecklist
  const t2 = performance.now();
  const checklist = retrieveChecklist(activeCategory);
  pushStep({
    tool: "retrieveChecklist",
    summary: `${categoryLabel} checklist retrieved (${checklist.length} decisions)`,
    elapsedMs: Math.max(1, Math.round(performance.now() - t2)),
    status: "ok",
  });

  const detectionMeta = {
    detectionConfidence: detected.confidence,
    detectionSignals: detected.signals,
    detectionReason: detected.reason,
    detectionMixed: detected.mixed,
  };

  // Saved sample path (zero AI calls, exact same deterministic logic)
  if (options.savedExtraction) {
    return buildAnalysisFromExtraction(
      text,
      activeCategory,
      options.savedExtraction,
      "saved",
      rawInjectionMatches,
      steps,
      pushStep,
      totalStart,
      { allowQuoteCorrection: false, savedConflicts: options.savedConflicts, ...detectionMeta },
    );
  }

  // Tool 3: extractPoints (single call for normal requests; sequential sentence-boundary chunks for long requests)
  const t3 = performance.now();
  const isLongRequest = text.length > CHUNK_THRESHOLD_CHARS && !options.simulateFailure;
  const chunks = isLongRequest ? splitTextIntoSentenceChunks(text, 700, 900) : [text];
  const analysisId = chunks.length > 1 ? generateAnalysisId() : undefined;

  let rawExtraction: RawExtractionResult;
  let partialResult = false;
  let partialWarning: string | undefined;
  const failedChunks: string[] = [];
  let lastChunkErr: unknown = null;

  try {
    if (chunks.length === 1) {
      rawExtraction = await extractPointsWithGemini(
        text,
        Boolean(options.simulateFailure),
        activeCategory,
      );
      if (rawExtraction.truncated) {
        partialResult = true;
        partialWarning = "Response was cut off (token limit). Showing the verified points recovered so far.";
      }
    } else {
      pushStep({
        tool: "extractPoints",
        summary: `Splitting long request (${text.length} chars) into ${chunks.length} sentence-safe sections`,
        elapsedMs: 1,
        status: "ok",
      });
      const mergedPoints: RawExtractionResult["points"] = [];
      const seenQuotes = new Map<string, number>();
      let anyTruncated = false;

      for (let i = 0; i < chunks.length; i += 1) {
        const chunk = chunks[i];
        try {
          const chunkRes = await extractPointsWithGemini(chunk, false, activeCategory, { analysisId });
          if (chunkRes.truncated) anyTruncated = true;
          for (const pt of chunkRes.points) {
            const normQ = normalise(pt.quote);
            if (!normQ) continue;
            const existingIdx = seenQuotes.get(normQ);
            if (existingIdx === undefined) {
              seenQuotes.set(normQ, mergedPoints.length);
              mergedPoints.push(pt);
            } else if (!mergedPoints[existingIdx].checklistId && pt.checklistId) {
              mergedPoints[existingIdx] = pt;
            }
          }
          pushStep({
            tool: "extractPoints",
            summary: `Section ${i + 1} of ${chunks.length} extracted (${chunkRes.points.length} point${chunkRes.points.length === 1 ? "" : "s"}${chunkRes.truncated ? ", truncated" : ""})`,
            elapsedMs: Math.max(1, Math.round(performance.now() - t3)),
            status: chunkRes.truncated ? "warn" : "ok",
          });
        } catch (err) {
          if (err instanceof GeminiServiceError && err.code === "GUEST_LIMIT") {
            throw err;
          }
          lastChunkErr = err;
          failedChunks.push(chunk);
          pushStep({
            tool: "extractPoints",
            summary: `Section ${i + 1} of ${chunks.length} could not be analysed — keeping other verified sections`,
            elapsedMs: Math.max(1, Math.round(performance.now() - t3)),
            status: "warn",
          });
        }
      }

      if (failedChunks.length === chunks.length) {
        throw lastChunkErr ?? new Error("All sections of the request failed extraction.");
      }

      rawExtraction = {
        projectType: categoryLabel,
        points: mergedPoints.map((p, idx) => ({ ...p, id: `p${idx + 1}` })),
        ...(anyTruncated ? { truncated: true } : {}),
      };

      if (failedChunks.length > 0 || anyTruncated) {
        partialResult = true;
        partialWarning =
          failedChunks.length > 0
            ? `${chunks.length - failedChunks.length} of ${chunks.length} sections analysed. ${failedChunks.length} section${failedChunks.length === 1 ? "" : "s"} could not be analysed.`
            : "Part of the response was cut off. Showing all verified points recovered.";
      }
    }
  } catch (err) {
    if (err instanceof GeminiServiceError && err.code === "GUEST_LIMIT") {
      throw err;
    }
    const isSimulated = err instanceof GeminiServiceError && err.code === "SIMULATED_FAILURE";
    const is429 = err instanceof GeminiServiceError && (err.status === 429 || err.code === "RATE_LIMIT");
    const reason = formatFallbackReason(err);

    if (is429 && callbacks.onRateLimitWait) {
      const waitSeconds = err.retryAfterSeconds ?? 15;
      pushStep({
        tool: "extractPoints",
        summary: `Rate limit reached — waiting ${waitSeconds}s before falling back`,
        detail: "Live AI is temporarily busy.",
        elapsedMs: Math.max(1, Math.round(performance.now() - t3)),
        status: "warn",
      });
      await callbacks.onRateLimitWait(waitSeconds, "Live AI is temporarily busy.");
    } else {
      pushStep({
        tool: "extractPoints",
        summary: isSimulated
          ? "Demo mode active — switching to rule-based fallback (no AI call made)"
          : is429
            ? "Rate limit reached — switching to limited rule-based results"
            : "Live AI is unavailable — switching to limited rule-based results",
        detail: isSimulated
          ? reason
          : "Live AI is unavailable. Showing limited rule-based results.",
        elapsedMs: Math.max(1, Math.round(performance.now() - t3)),
        status: isSimulated ? "warn" : "error",
      });
    }

    const fb = runFallbackAnalysis(text, reason, steps, totalStart, activeCategory);
    return { ...fb, ...detectionMeta, dataSource: "fallback" };
  }

  const finalState = await buildAnalysisFromExtraction(
    text,
    activeCategory,
    rawExtraction,
    "live",
    rawInjectionMatches,
    steps,
    pushStep,
    totalStart,
    {
      allowQuoteCorrection: true,
      simulateFailure: options.simulateFailure,
      partialResult,
      partialWarning,
      failedChunks: failedChunks.length > 0 ? failedChunks : undefined,
      ...detectionMeta,
    },
  );

  // Store ONLY complete, non-partial live results in session cache
  if (finalState.status === "complete" && !finalState.fallbackMode && !finalState.partialResult) {
    analysisCache.set(cacheKey, finalState);
  }

  return finalState;
}

/**
 * Retries only the failed sections of a partial result and merges newly verified points
 * into the existing analysis state against the FULL original request text.
 */
export async function retryFailedChunks(
  state: AgentState,
  options: { simulateFailure?: boolean } = {},
): Promise<{ nextState: AgentState; error?: string }> {
  const category: ProjectCategory = state.category ?? "website";
  const pending = state.failedChunks ?? [];
  if (pending.length === 0) {
    return { nextState: state };
  }

  const analysisId = generateAnalysisId();
  const stillFailed: string[] = [];
  const recoveredPoints: Point[] = [];
  const existingQuotes = new Set(state.points.map((p) => normalise(p.quote)).filter(Boolean));
  let lastError: unknown = null;

  for (const chunk of pending) {
    try {
      const res = await extractPointsWithGemini(
        chunk,
        Boolean(options.simulateFailure),
        category,
        { analysisId },
      );
      for (const rp of res.points) {
        const normQ = normalise(rp.quote);
        if (!normQ || existingQuotes.has(normQ)) continue;
        existingQuotes.add(normQ);
        recoveredPoints.push({
          id: `retry-${state.points.length + recoveredPoints.length + 1}`,
          kind: rp.kind === "requirement" || rp.kind === "context_fact" || rp.kind === "unclear" ? rp.kind : "unclear",
          text: String(rp.text || "").trim(),
          quote: String(rp.quote || "").trim(),
          checklistId: normalizeChecklistId(rp.checklistId, category),
          reason: rp.reason ? String(rp.reason).trim() : undefined,
          vagueTerms: Array.isArray(rp.vagueTerms) ? rp.vagueTerms.map(String) : [],
          sourceLabel: "Request",
          sourceId: "request",
          quoteVerified: false,
          quoteSpan: null,
          needsHumanReview: false,
          reviewStatus: "pending",
        });
      }
    } catch (err) {
      if (err instanceof GeminiServiceError && err.code === "GUEST_LIMIT") {
        throw err;
      }
      lastError = err;
      stillFailed.push(chunk);
    }
  }

  if (recoveredPoints.length === 0 && stillFailed.length === pending.length) {
    return {
      nextState: state,
      error: lastError ? formatFallbackReason(lastError) : "Could not analyse the remaining sections.",
    };
  }

  const validated = validateEvidence(recoveredPoints, state.originalText, "request");
  const merged = downgradeVagueOnlyPoints([...state.points, ...validated.points]);
  const nextSubFields = syncSubFieldsFromPoints({ ...state.subFields }, validated.points, category);
  const nextState = recalculateState(state, {
    points: merged,
    subFields: nextSubFields,
  });

  const step: AgentStep = {
    id: nextState.steps.length + 1,
    tool: "extractPoints",
    summary:
      stillFailed.length === 0
        ? `Retried remaining section(s) — recovered ${validated.matchedCount} verified point(s)`
        : `Retried remaining section(s) — recovered ${validated.matchedCount}, ${stillFailed.length} still pending`,
    elapsedMs: 1,
    status: stillFailed.length === 0 ? "ok" : "warn",
  };

  return {
    nextState: {
      ...nextState,
      steps: [...nextState.steps, step],
      partialResult: stillFailed.length > 0,
      partialWarning:
        stillFailed.length > 0
          ? `${stillFailed.length} section${stillFailed.length === 1 ? "" : "s"} still could not be analysed (${formatFallbackReason(lastError)}).`
          : undefined,
      failedChunks: stillFailed.length > 0 ? stillFailed : undefined,
    },
  };
}

/**
 * Applies a parsed reply extraction deterministically: validates quotes strictly
 * against the reply text, rejects vague-only quotes from becoming Confirmed,
 * rewrites confirmed titles to stay neutral (no "Unclear"), annotates resolved
 * Unclear cards, and updates brief, readiness score, and ranked questions.
 */
export function applyReplyExtraction(
  state: AgentState,
  rawReplyText: string,
  rawReply: RawReplyExtractionResult,
  elapsedMs = 1,
): AgentState {
  const category: ProjectCategory = state.category ?? "website";
  const replyText = rawReplyText.trim();
  const replyNumber = state.replies.length + 1;
  const sourceId = `reply-${replyNumber}`;
  const sourceLabel = `Client reply ${replyNumber}`;
  const replyInjectionMatches = detectInjectionMatches(replyText);
  const nextSubFields: Partial<Record<SubFieldKey, SubFieldState>> = { ...state.subFields };
  const addedPoints: Point[] = [];
  const changes: WhatChangedRow[] = [];
  const changedFieldKeys = new Set<string>();
  const resolvedByReplyChecklist = new Map<ChecklistId, { value: string; source: string }>();
  const newChangedIssues: ProjectIssue[] = [];
  let nextHistory = appendHistoryEvent(state.historyEvents, "client_reply_received", {
    decisionId: null,
    newValue: replyText.slice(0, 160),
    sourceQuote: replyText.slice(0, 160),
    sourceLabel,
  });
  let matched = 0;
  let failed = 0;

  for (let i = 0; i < rawReply.decisions.length; i++) {
    const rd = rawReply.decisions[i];
    if (isPointInjectionLike({ text: rd.value, quote: rd.quote })) {
      continue;
    }

    const span = verifyQuoteSpan(rd.quote, replyText, sourceId);
    const verified = Boolean(span);
    if (verified) matched += 1;
    else failed += 1;

    const sfKey = rd.subField;
    const prev = nextSubFields[sfKey];
    if (!prev) continue;

    const vagueCheck = verified ? isVagueOnlyQuote(rd.quote) : { isVagueOnly: false as const };
    const canConfirm = verified && rd.state !== "unclear" && !vagueCheck.isVagueOnly;

    // Never confirm a field without a verified non-vague quote in the reply text
    const effectiveState: DecisionState = canConfirm ? rd.state : "unclear";
    const rawValue = verified
      ? rd.value
      : "Quote could not be verified in the reply text";
    const effectiveValue = canConfirm ? sanitizeConfirmedTitle(rawValue) : rawValue;

    const prevStatusStr = formatDecisionStatus(prev.state, prev.value);
    const nextStatusStr = formatDecisionStatus(effectiveState, effectiveValue);

    // Phase 2.6: Do NOT silently overwrite an already-confirmed/not_required decision.
    const prevWasConfirmed = prev.state === "confirmed" || prev.state === "not_required";
    const valueDiffers =
      normalise(prev.value) !== normalise(effectiveValue) && prevStatusStr !== nextStatusStr;
    if (canConfirm && prevWasConfirmed && valueDiffers) {
      const chgIssue = createChangedDecisionIssue({
        checklistId: prev.checklistId,
        subField: sfKey,
        label: prev.label,
        previousValue: prev.value,
        previousQuote: prev.quote,
        previousSourceId: prev.sourceId,
        previousSourceLabel: prev.sourceLabel,
        proposedValue: effectiveValue,
        proposedQuote: rd.quote,
        replyNumber,
        replySourceId: sourceId,
        replySourceLabel: sourceLabel,
      });
      newChangedIssues.push(chgIssue);
      nextHistory = appendHistoryEvent(nextHistory, "conflict_detected", {
        decisionId: prev.checklistId,
        oldValue: prev.value,
        newValue: effectiveValue,
        sourceQuote: rd.quote,
        sourceLabel,
      });
      changes.push({
        decision: prev.label,
        previousStatus: prevStatusStr,
        updatedStatus: `Pending approval: ${nextStatusStr}`,
        checklistId: prev.checklistId,
        changed: false,
        replyNumber,
      });
      addedPoints.push({
        id: `${sourceId}-p${i + 1}`,
        kind: "unclear",
        text: `${prev.label}: proposed change to ${effectiveValue}`,
        quote: rd.quote,
        checklistId: normalizeChecklistId(rd.checklistId, category),
        reason: `Changes previously confirmed "${prev.value}" — human approval required.`,
        vagueTerms: [],
        sourceLabel,
        sourceId,
        quoteVerified: verified,
        quoteSpan: span,
        needsHumanReview: true,
        reviewStatus: "pending",
      });
      continue;
    }

    const changed = prevStatusStr !== nextStatusStr;
    if (changed) {
      changedFieldKeys.add(prev.checklistId);
      changedFieldKeys.add(sfKey);
    }

    nextSubFields[sfKey] = {
      ...prev,
      state: effectiveState,
      value: effectiveValue,
      quote: rd.quote,
      sourceLabel,
      sourceId,
      quoteVerified: verified,
      needsHumanReview: !canConfirm,
      updatedAtReply: replyNumber,
    };

    if (canConfirm && (effectiveState === "confirmed" || effectiveState === "not_required")) {
      resolvedByReplyChecklist.set(prev.checklistId, {
        value: effectiveValue,
        source: sourceLabel,
      });
      if (changed) {
        nextHistory = appendHistoryEvent(nextHistory, "requirement_confirmed", {
          decisionId: prev.checklistId,
          oldValue: prevStatusStr,
          newValue: effectiveValue,
          sourceQuote: rd.quote,
          sourceLabel,
        });
      }
    }

    changes.push({
      decision: prev.label,
      previousStatus: prevStatusStr,
      updatedStatus: nextStatusStr,
      checklistId: prev.checklistId,
      changed,
      replyNumber,
    });

    const reason = !verified
      ? "Quote could not be verified in the source text"
      : vagueCheck.isVagueOnly && vagueCheck.matchedTerm
        ? `Vague term: ${vagueCheck.matchedTerm} has no measurable meaning`
        : undefined;

    addedPoints.push({
      id: `${sourceId}-p${i + 1}`,
      kind: canConfirm ? "requirement" : "unclear",
      text: canConfirm
        ? sanitizeConfirmedTitle(`${prev.label}: ${effectiveValue}`)
        : `${prev.label}: ${effectiveValue}`,
      quote: rd.quote,
      checklistId: normalizeChecklistId(rd.checklistId, category),
      reason,
      vagueTerms: vagueCheck.matchedTerm ? [vagueCheck.matchedTerm] : [],
      sourceLabel,
      sourceId,
      quoteVerified: verified,
      quoteSpan: span,
      needsHumanReview: !canConfirm,
      reviewStatus: "pending",
    });
  }

  // Always explicitly surface TBC sibling sub-fields when only part of a group was answered
  const touchedImages = changes.some((c) => c.decision === "Product images" || c.decision === "Images & media");
  const touchedText = changes.some((c) => c.decision === "Product descriptions and text" || c.decision === "App copy & text");
  if (touchedImages && !touchedText && nextSubFields.product_text?.state === "missing") {
    changes.push({
      decision: nextSubFields.product_text.label,
      previousStatus: "To be confirmed",
      updatedStatus: "To be confirmed",
      checklistId: "content_provider",
      changed: false,
      replyNumber,
    });
  }

  const touchedFulfilment = changes.some((c) => c.decision === "Order fulfilment");
  const touchedPap = changes.some((c) => c.decision === "Payment at pickup");
  if (touchedFulfilment && !touchedPap && nextSubFields.payment_at_pickup?.state === "missing") {
    changes.push({
      decision: "Payment at pickup",
      previousStatus: "To be confirmed",
      updatedStatus: "To be confirmed",
      checklistId: "order_fulfilment_payment",
      changed: false,
      replyNumber,
    });
  }

  // Also explicitly show Style still Unclear if it remains unclear
  if (
    nextSubFields.style_reference?.state === "unclear" &&
    !changes.some((c) => c.checklistId === "style_reference")
  ) {
    changes.push({
      decision: "Style",
      previousStatus: "Unclear",
      updatedStatus: "Unclear (example references needed)",
      checklistId: "style_reference",
      changed: false,
      replyNumber,
    });
  }

  // Clear prior checklist manual approval only for fields freshly updated by a verified client reply
  const nextChecklistApprovals: Partial<Record<ChecklistId, ChecklistApprovalRecord>> = {
    ...(state.checklistApprovals ?? {}),
  };
  for (const ch of changes) {
    if (ch.changed) {
      delete nextChecklistApprovals[ch.checklistId];
    }
  }

  const nextReplies = [
    ...state.replies,
    {
      number: replyNumber,
      id: sourceId,
      label: sourceLabel,
      text: replyText,
      changes,
    },
  ];
  const allSources = buildQuoteSources({ originalText: state.originalText, replies: nextReplies });
  const preliminaryPoints = [...state.points, ...addedPoints];
  const nextIssues = detectDeterministicIssues(
    category,
    allSources,
    preliminaryPoints,
    nextSubFields,
    [...(state.issues ?? []), ...newChangedIssues],
  );
  const blockedIds = getOpenContradictionChecklistIds(nextIssues);

  // Annotate existing Unclear cards whose checklist decision became Confirmed in this reply
  const preliminaryDecisions = buildDecisionsFromState(
    preliminaryPoints,
    nextSubFields,
    nextChecklistApprovals,
    state.dismissedChecklistIds ?? [],
    category,
    blockedIds,
  );
  const confirmedDecisionMap = new Map<ChecklistId, { value: string; source: string }>();
  for (const d of preliminaryDecisions) {
    if (d.state === "confirmed" || d.state === "not_required") {
      const replyInfo = resolvedByReplyChecklist.get(d.checklistId);
      if (replyInfo) {
        confirmedDecisionMap.set(d.checklistId, {
          value: replyInfo.value,
          source: replyInfo.source,
        });
      }
    }
  }

  const updatedExistingPoints = state.points.map((pt) => {
    if (pt.kind !== "unclear" || !pt.checklistId) return pt;
    const resolved = confirmedDecisionMap.get(pt.checklistId);
    if (!resolved) return pt;
    return {
      ...pt,
      resolvedByValue: resolved.value,
      resolvedBySource: resolved.source,
    };
  });

  const nextPoints = [...updatedExistingPoints, ...addedPoints];
  const nextDecisions = buildDecisionsFromState(
    nextPoints,
    nextSubFields,
    nextChecklistApprovals,
    state.dismissedChecklistIds ?? [],
    category,
    blockedIds,
  );
  const nextQuestions = rankQuestions(nextDecisions, category, nextIssues);
  const nextReadiness = calculateReadiness(nextDecisions, category, nextIssues);
  const nextAssumptions = buildAssumptionGuard(state.originalText, nextPoints, nextSubFields, category);
  const generated = generateBrief(
    state.projectType,
    nextPoints,
    nextSubFields,
    nextChecklistApprovals,
    category,
    blockedIds,
  );
  const nextDeliverables = generateDeliverables(nextPoints, state.deliverables, blockedIds);

  const changedCount = changes.filter((c) => c.changed).length;
  const chgSummary =
    newChangedIssues.length > 0
      ? ` · ${newChangedIssues.length} changed decision(s) awaiting approval`
      : "";
  const step: AgentStep = {
    id: state.steps.length + 1,
    tool: "updateFromReply",
    summary: `${sourceLabel}: ${matched} of ${matched + failed} reply quotes verified · ${changedCount} fields updated${chgSummary} · Readiness now ${nextReadiness.score}/100`,
    elapsedMs,
    status: failed > 0 || newChangedIssues.length > 0 ? "warn" : "ok",
  };

  const totalSpans = state.verification.totalSpans + addedPoints.length;
  const matchedSpans = state.verification.matchedSpans + matched;

  return {
    ...state,
    checklistApprovals: nextChecklistApprovals,
    points: nextPoints,
    subFields: nextSubFields,
    decisions: nextDecisions,
    questions: nextQuestions,
    readiness: nextReadiness,
    assumptions: nextAssumptions,
    briefFields: generated.fields,
    briefText: generated.text,
    briefEdited: false,
    changedFieldKeys: Array.from(changedFieldKeys),
    deliverables: nextDeliverables,
    issues: nextIssues,
    historyEvents: nextHistory,
    steps: [
      ...state.steps,
      ...(replyInjectionMatches.length > 0
        ? [
            {
              id: state.steps.length + 1,
              tool: "injectionGuard",
              summary: `Instruction-like text ignored (${replyInjectionMatches.length} phrase(s))`,
              elapsedMs: 1,
              status: "ok" as const,
            },
          ]
        : []),
      {
        ...step,
        id: state.steps.length + (replyInjectionMatches.length > 0 ? 2 : 1),
      },
    ],
    verification: {
      ...state.verification,
      totalSpans,
      matchedSpans,
      failedSpans: totalSpans - matchedSpans,
    },
    injectionDetected: state.injectionDetected || replyInjectionMatches.length > 0,
    injectionMatches: Array.from(new Set([...state.injectionMatches, ...replyInjectionMatches])),
    replies: nextReplies,
    latestChanges: changes,
  };
}

/**
 * Tool 8: updateFromReply(state, replyText)
 * Extracts decisions from the reply, validates every quote against the REPLY text,
 * merges granular sub-fields, records a "What changed" table, and regenerates brief/readiness/questions.
 */
export async function updateFromReply(
  state: AgentState,
  rawReplyText: string,
  options: { simulateFailure?: boolean } = {},
): Promise<{ nextState: AgentState; error?: string; rateLimitRetryAfterSeconds?: number }> {
  const replyText = rawReplyText.trim();
  if (!replyText) {
    return { nextState: state, error: "Please paste the client's reply before updating." };
  }

  const replyNumber = state.replies.length + 1;
  const sourceLabel = `Client reply ${replyNumber}`;
  const tStart = performance.now();

  let rawReply: RawReplyExtractionResult;
  try {
    rawReply = await extractReplyWithGemini(
      replyText,
      Boolean(options.simulateFailure),
      state.category ?? "website",
    );
  } catch (err) {
    const is429 = err instanceof GeminiServiceError && (err.status === 429 || err.code === "RATE_LIMIT");
    const message = err instanceof Error ? err.message : "Could not analyse the client reply.";
    const step: AgentStep = {
      id: state.steps.length + 1,
      tool: "updateFromReply",
      summary: is429
        ? `${sourceLabel} hit rate limit (429) — existing brief preserved`
        : `${sourceLabel} extraction failed — existing brief preserved`,
      detail: message,
      elapsedMs: Math.max(1, Math.round(performance.now() - tStart)),
      status: is429 ? "warn" : "error",
    };
    return {
      nextState: { ...state, steps: [...state.steps, step] },
      error: `${message} Your existing analysis was not changed.`,
      rateLimitRetryAfterSeconds: is429 ? err.retryAfterSeconds ?? 15 : undefined,
    };
  }

  const elapsed = Math.max(1, Math.round(performance.now() - tStart));
  let nextState = applyReplyExtraction(state, replyText, rawReply, elapsed);
  const category = nextState.category ?? "website";
  const tConflict = performance.now();

  if (options.simulateFailure) {
    nextState = {
      ...nextState,
      conflictCheckNotice: AI_CONFLICT_CHECK_SKIPPED_MESSAGE,
      steps: [
        ...nextState.steps,
        {
          id: nextState.steps.length + 1,
          tool: "detectConflicts",
          summary: AI_CONFLICT_CHECK_SKIPPED_MESSAGE,
          elapsedMs: 1,
          status: "warn",
        },
      ],
    };
    return { nextState };
  }

  try {
    const replyPayload = nextState.replies.map((r) => ({ label: r.label, text: r.text }));
    const aiRes = await detectConflictsWithGemini(
      nextState.originalText,
      replyPayload,
      false,
      category,
    );
    const allSources = buildQuoteSources({
      originalText: nextState.originalText,
      replies: nextState.replies,
    });
    const existingIssues = nextState.issues ?? [];
    const verifiedAi = verifyAiConflictSuggestions(
      aiRes.suggestions,
      allSources,
      category,
      existingIssues,
    );
    const mergedIssues =
      verifiedAi.accepted.length > 0 ? [...existingIssues, ...verifiedAi.accepted] : existingIssues;

    if (verifiedAi.accepted.length > 0) {
      const blockedIds = getOpenContradictionChecklistIds(mergedIssues);
      const nextDecisions = buildDecisionsFromState(
        nextState.points,
        nextState.subFields,
        nextState.checklistApprovals ?? {},
        nextState.dismissedChecklistIds ?? [],
        category,
        blockedIds,
      );
      const nextQuestions = rankQuestions(nextDecisions, category, mergedIssues);
      const nextReadiness = calculateReadiness(nextDecisions, category, mergedIssues);
      const generated = generateBrief(
        nextState.projectType,
        nextState.points,
        nextState.subFields,
        nextState.checklistApprovals ?? {},
        category,
        blockedIds,
      );
      const nextDeliverables = generateDeliverables(
        nextState.points,
        nextState.deliverables,
        blockedIds,
      );
      const newHistory: ProjectHistoryEvent[] = verifiedAi.accepted.map((issue) => ({
        eventType: "conflict_detected",
        decisionId: issue.involvedDecisionIds[0] ?? null,
        oldValue: issue.evidenceQuotes[0]?.quote ?? null,
        newValue: issue.evidenceQuotes[1]?.quote ?? issue.plainLanguageExplanation,
        sourceQuote: issue.evidenceQuotes[0]?.quote ?? null,
        sourceLabel: "AI-suggested – Review required",
        createdAt: new Date().toISOString(),
      }));

      nextState = {
        ...nextState,
        issues: mergedIssues,
        conflictCheckNotice: undefined,
        decisions: nextDecisions,
        questions: nextQuestions,
        readiness: nextReadiness,
        briefFields: generated.fields,
        briefText: nextState.briefEdited ? nextState.briefText : generated.text,
        deliverables: nextDeliverables,
        historyEvents: [...(nextState.historyEvents ?? []), ...newHistory],
        steps: [
          ...nextState.steps,
          {
            id: nextState.steps.length + 1,
            tool: "detectConflicts",
            summary: `AI conflict check after ${sourceLabel}: ${verifiedAi.accepted.length} new issue(s)${verifiedAi.rejectedCount > 0 ? `, ${verifiedAi.rejectedCount} unverified pair(s) rejected` : ""}`,
            elapsedMs: Math.max(1, Math.round(performance.now() - tConflict)),
            status: "warn",
          },
        ],
      };
    } else {
      nextState = {
        ...nextState,
        conflictCheckNotice: undefined,
        steps:
          verifiedAi.rejectedCount > 0
            ? [
                ...nextState.steps,
                {
                  id: nextState.steps.length + 1,
                  tool: "detectConflicts",
                  summary: `AI conflict check after ${sourceLabel}: no new verified issues (${verifiedAi.rejectedCount} unverified pair(s) rejected)`,
                  elapsedMs: Math.max(1, Math.round(performance.now() - tConflict)),
                  status: "ok",
                },
              ]
            : nextState.steps,
      };
    }
  } catch (err) {
    const detail = err instanceof Error ? err.message : AI_CONFLICT_CHECK_SKIPPED_MESSAGE;
    nextState = {
      ...nextState,
      conflictCheckNotice: AI_CONFLICT_CHECK_SKIPPED_MESSAGE,
      steps: [
        ...nextState.steps,
        {
          id: nextState.steps.length + 1,
          tool: "detectConflicts",
          summary: AI_CONFLICT_CHECK_SKIPPED_MESSAGE,
          detail,
          elapsedMs: Math.max(1, Math.round(performance.now() - tConflict)),
          status: "warn",
        },
      ],
    };
  }

  return { nextState };
}
