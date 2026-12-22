import { WEBSITE_CHECKLIST } from "../data/checklist.ts";
import {
  buildAssumptionGuard,
  createInitialSubFields,
  generateBrief,
  generateDeliverables,
  syncMarkdownBrief,
} from "./brief.ts";
import { runFallbackAnalysis } from "./fallback.ts";
import {
  correctQuotesWithGemini,
  extractPointsWithGemini,
  extractReplyWithGemini,
  GeminiServiceError,
} from "./gemini.ts";
import { rankQuestions } from "./ranker.ts";
import { calculateReadiness } from "./readiness.ts";
import {
  assessClarificationEvidence,
  detectInjectionMatches,
  findVagueHighlights,
  isPointInjectionLike,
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
  Point,
  RawExtractionResult,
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

export function retrieveChecklist(projectType: string): ChecklistItem[] {
  if (projectType.toLowerCase().includes("website")) {
    return WEBSITE_CHECKLIST;
  }
  return [];
}

function normalizeChecklistId(raw: string | null | undefined): ChecklistId | null {
  if (!raw) return null;
  const valid = WEBSITE_CHECKLIST.some((c) => c.id === raw);
  return valid ? (raw as ChecklistId) : null;
}

function formatDecisionStatus(state: DecisionState, summary?: string): string {
  if (state === "not_required") return "Not required";
  if (state === "confirmed") return summary && summary !== "To be confirmed" ? summary : "Confirmed";
  if (state === "unclear") return summary && summary !== "To be confirmed" ? `Unclear (${summary})` : "Unclear";
  return "To be confirmed";
}

function syncSubFieldsFromPoints(
  existing: Record<SubFieldKey, SubFieldState>,
  points: Point[],
): Record<SubFieldKey, SubFieldState> {
  const next: Record<SubFieldKey, SubFieldState> = { ...existing };

  const subFieldResolvedAt = new Map<SubFieldKey, number>();

  for (const p of points) {
    if (p.reviewStatus === "rejected" || !p.checklistId) continue;
    // Skip raw points auto-added by updateFromReply so initial sync doesn't clobber replies,
    // while still syncing user-verified clarifications that quoted a client reply.
    if (p.sourceId.startsWith("reply-") && !p.clarifiedByUser) continue;

    const isConfirmed = p.kind !== "unclear" && p.quoteVerified;
    const targetState: DecisionState = isConfirmed ? "confirmed" : "unclear";
    const valueText = isConfirmed ? (p.clarifiedValue || p.text) : (p.reason || p.text);

    const mapToSubField = (key: SubFieldKey) => {
      const current = next[key];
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

      // Do not overwrite confirmed reply data, user-verified clarifications, or downgrade confirmed with unclear
      if (current.updatedAtReply) return;
      if (existingResolvedAt > 0) return;
      if (current.state === "confirmed" && targetState === "unclear") return;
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

    if (p.checklistId === "budget") mapToSubField("budget");
    if (p.checklistId === "deadline") mapToSubField("deadline");
    if (p.checklistId === "pages") mapToSubField("pages");
    if (p.checklistId === "style_reference") mapToSubField("style_reference");
    if (p.checklistId === "hosting_domain") mapToSubField("hosting_domain");
    if (p.checklistId === "content_provider") {
      const lower = `${p.text} ${p.quote}`.toLowerCase();
      const mentionsImages = /photo|image|picture|media|screenshot/.test(lower);
      const mentionsText = /\b(text|copy|description|content|writing)\b/.test(lower);
      if (mentionsImages && !mentionsText) {
        mapToSubField("product_images");
      } else if (mentionsText && !mentionsImages) {
        mapToSubField("product_text");
      } else {
        mapToSubField("product_images");
        if (mentionsText) mapToSubField("product_text");
      }
    }
    if (p.checklistId === "order_fulfilment_payment") {
      const lower = `${p.text} ${p.quote}`.toLowerCase();
      const mentionsPayment = /\b(pay|payment|upi|card|cod|cash|donate|donation)\b/.test(lower);
      const mentionsFulfil = /\b(pickup|pick-up|delivery|deliver|shipping|ship|store pickup)\b/.test(lower);
      if (mentionsPayment) mapToSubField("online_payment");
      if (mentionsFulfil) mapToSubField("order_fulfilment");
      if (!mentionsPayment && !mentionsFulfil) {
        mapToSubField("order_fulfilment");
      }
    }
  }

  return next;
}

export function buildDecisionsFromState(
  points: Point[],
  subFields: Record<SubFieldKey, SubFieldState>,
  checklistApprovals: Partial<Record<ChecklistId, ChecklistApprovalRecord>> = {},
  dismissedChecklistIds: ChecklistId[] = [],
): Decision[] {
  const activePoints = points.filter((p) => p.reviewStatus !== "rejected");
  const dismissedSet = new Set(dismissedChecklistIds);

  return WEBSITE_CHECKLIST.map((item) => {
    const relatedPoints = activePoints.filter((p) => p.checklistId === item.id);
    const evidenceIds = relatedPoints.map((p) => p.id);
    const needsReview = relatedPoints.some((p) => p.needsHumanReview);
    const allApproved = relatedPoints.length > 0 && relatedPoints.every((p) => p.reviewStatus === "approved");
    const reviewStatus: ReviewStatus = dismissedSet.has(item.id)
      ? "rejected"
      : allApproved
        ? "approved"
        : "pending";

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
      const resolvedCount = [op, of, pap].filter(
        (s) => s.state === "confirmed" || s.state === "not_required",
      ).length;
      const hasUnclear = [op, of, pap].some((s) => s.state === "unclear");

      if (resolvedCount >= 2 || (of.state === "confirmed" && (op.state === "confirmed" || op.state === "not_required"))) {
        const parts = [
          `Online payment: ${op.state === "missing" ? "To be confirmed" : op.value}`,
          `Fulfilment: ${of.state === "missing" ? "To be confirmed" : of.value}`,
          `Payment at pickup: ${pap.state === "missing" ? "To be confirmed" : pap.value}`,
        ];
        return {
          checklistId: item.id,
          label: item.label,
          weight: item.weight,
          state: "confirmed",
          summary: parts.join(" · "),
          sourceLabel: of.sourceLabel || op.sourceLabel || "Request",
          evidencePointIds: evidenceIds,
          needsHumanReview: needsReview || Boolean(of.needsHumanReview || op.needsHumanReview),
          reviewStatus,
        };
      }
      if (resolvedCount === 1) {
        const chosen = [op, of, pap].find((s) => s.state === "confirmed" || s.state === "not_required")!;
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
      const imgOk = imgs.state === "confirmed" || imgs.state === "not_required";
      const txtOk = txt.state === "confirmed" || txt.state === "not_required";

      if (imgOk && txtOk) {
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
          summary: `Images: ${imgOk ? imgs.value : "To be confirmed"} · Text: ${txtOk ? txt.value : "To be confirmed"}`,
          sourceLabel: (imgOk ? imgs.sourceLabel : txt.sourceLabel) || "Request",
          evidencePointIds: evidenceIds,
          needsHumanReview: needsReview,
          reviewStatus,
          reason: imgOk
            ? "Product images confirmed, but product descriptions and text are still To be confirmed."
            : "Text confirmed, but product images are still To be confirmed.",
        };
      }
      if (imgs.state === "unclear" || txt.state === "unclear") {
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
 * Dynamic resolver for ANY unclear decision (checklist-mapped or unmapped).
 * Preserves the original client wording and original source quote, validates the
 * evidence quote strictly across the original request and all client replies, and
 * promotes the item to Confirmed ONLY when verified, concrete, supported, and approved.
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
  const clarifiedValue = input.clarifiedValue.trim();
  const evidenceQuote = input.evidenceQuote.trim();
  const sources = buildQuoteSources(state);

  const match = evidenceQuote ? verifyQuoteAcrossSources(evidenceQuote, sources) : null;

  if (!match) {
    const feedback = evidenceQuote
      ? "Evidence quote could not be matched verbatim in the original request or any client reply. Use exact client wording or add a Client Reply first."
      : "An exact evidence quote from the original request or a client reply is required before confirming.";
    const nextPoints = state.points.map((p) =>
      p.id === pointId
        ? {
            ...p,
            kind: "unclear" as const,
            originalText,
            originalQuote,
            clarifiedValue: clarifiedValue || p.clarifiedValue,
            draftEvidenceQuote: evidenceQuote,
            reason: input.reason !== undefined ? input.reason : p.reason,
            clarificationFeedback: feedback,
            reviewStatus: "pending" as ReviewStatus,
          }
        : p,
    );
    return {
      nextState: recalculateState(state, { points: nextPoints }),
      resolved: false,
      feedback,
    };
  }

  const assessment = assessClarificationEvidence(clarifiedValue, match.matchedQuote);
  if (!assessment.supported) {
    const feedback =
      assessment.reason ||
      "This clarification is still ambiguous or unsupported by the evidence quote.";
    const nextPoints = state.points.map((p) =>
      p.id === pointId
        ? {
            ...p,
            kind: "unclear" as const,
            originalText,
            originalQuote,
            clarifiedValue,
            draftEvidenceQuote: match.matchedQuote,
            reason: input.reason !== undefined ? input.reason : p.reason,
            clarificationFeedback: feedback,
            reviewStatus: "pending" as ReviewStatus,
          }
        : p,
    );
    return {
      nextState: recalculateState(state, { points: nextPoints }),
      resolved: false,
      feedback,
    };
  }

  // Verified and supported, but user saved a draft without approving yet
  if (!input.approve) {
    const feedback = `Evidence verified in ${match.sourceLabel}. Click Approve to confirm and add to the brief.`;
    const nextPoints = state.points.map((p) =>
      p.id === pointId
        ? {
            ...p,
            kind: "unclear" as const,
            originalText,
            originalQuote,
            clarifiedValue,
            draftEvidenceQuote: match.matchedQuote,
            reason: input.reason !== undefined ? input.reason : p.reason,
            clarificationFeedback: feedback,
            reviewStatus: "pending" as ReviewStatus,
          }
        : p,
    );
    return {
      nextState: recalculateState(state, { points: nextPoints }),
      resolved: false,
      feedback,
    };
  }

  // Verified, concrete, supported, and explicitly approved -> promote to Confirmed
  const resolvedAt = Date.now();
  const targetKind = target.originalKind === "context_fact" ? "context_fact" : "requirement";
  const nextPoints = state.points.map((p) =>
    p.id === pointId
      ? {
          ...p,
          originalKind: p.originalKind ?? "unclear",
          originalText,
          originalQuote,
          kind: targetKind as Point["kind"],
          text: clarifiedValue,
          clarifiedValue,
          quote: match.matchedQuote,
          draftEvidenceQuote: undefined,
          sourceId: match.sourceId,
          sourceLabel: match.sourceLabel,
          quoteVerified: true,
          quoteSpan: match.span,
          needsHumanReview: false,
          reviewStatus: "approved" as ReviewStatus,
          clarifiedByUser: true,
          clarificationFeedback: undefined,
          resolvedAt,
        }
      : p,
  );

  const briefFieldKey = getBriefFieldKeyForChecklist(target.checklistId, target.id);
  const changedKeys = Array.from(
    new Set([
      ...(target.checklistId ? [target.checklistId] : []),
      briefFieldKey,
    ]),
  );

  const recalculated = recalculateState(state, {
    points: nextPoints,
    changedFieldKeys: changedKeys,
  });

  const matchedCount = recalculated.points.filter((p) => p.quoteVerified).length;
  const step: AgentStep = {
    id: recalculated.steps.length + 1,
    tool: "resolveUnclear",
    summary: `Resolved unclear item → Confirmed (${match.sourceLabel} verified) · Readiness now ${recalculated.readiness.score}/100`,
    detail: `Original: "${originalText}" → Confirmed: "${clarifiedValue}"`,
    elapsedMs: 1,
    status: "ok",
  };

  return {
    nextState: {
      ...recalculated,
      steps: [...recalculated.steps, step],
      verification: {
        ...recalculated.verification,
        totalSpans: recalculated.points.length,
        matchedSpans: matchedCount,
        failedSpans: recalculated.points.length - matchedCount,
      },
    },
    resolved: true,
  };
}

const CHECKLIST_PLACEHOLDER_REGEX = /^(?:not\s+stated\s+by\s+client|to\s+be\s+confirmed|tbd|pending|unknown|unclear|-|\?|\s)*$/i;

export function isChecklistPlaceholderValue(value: string): boolean {
  return CHECKLIST_PLACEHOLDER_REGEX.test(value.trim());
}

export interface UpdateChecklistDecisionInput {
  action: "approve" | "edit" | "reject" | "reset";
  value?: string;
}

export interface UpdateChecklistDecisionResult {
  nextState: AgentState;
  approved: boolean;
  needsValue?: boolean;
  feedback?: string;
}

/**
 * Single dynamic handler for ALL built-in checklist decisions (no source quote required).
 * Updates canonical checklistApprovals, subFields, decisions, Confirmed Values table,
 * Editable Brief, Markdown Brief (preserving unrelated manual edits), Readiness, and Ranked Questions.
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

  // approve or edit -> use provided value or the decision's existing non-placeholder value
  const candidateValue = (input.value !== undefined ? input.value : existingDecision.summary).trim();
  if (isChecklistPlaceholderValue(candidateValue)) {
    return {
      nextState: state,
      approved: false,
      needsValue: true,
      feedback: "Enter a confirmed value before approving this checklist decision.",
    };
  }

  const isNotRequired = /^not\s*(?:required|needed|applicable)$/i.test(candidateValue);
  nextApprovals[checklistId] = {
    checklistId,
    value: candidateValue,
    state: isNotRequired ? "not_required" : "confirmed",
    sourceLabel: "Checklist (approved)",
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
    summary: `Approved checklist decision "${existingDecision.label}": ${candidateValue} · Readiness now ${recalculated.readiness.score}/100`,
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
  const checklistApprovals = merged.checklistApprovals ?? {};
  const dismissedChecklistIds = merged.dismissedChecklistIds ?? [];

  const rebuiltSubFields = overrides?.subFields
    ? { ...overrides.subFields }
    : syncSubFieldsFromPoints(createInitialSubFields(), merged.points);

  // Preserve reply-sourced subFields ONLY when not overridden by a newer user-verified clarification
  if (!overrides?.subFields) {
    (Object.keys(state.subFields) as SubFieldKey[]).forEach((k) => {
      const prevSub = state.subFields[k];
      const rebuiltSub = rebuiltSubFields[k];
      if (!prevSub.updatedAtReply) return;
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
  // so AssumptionGuard and downstream checks stay strictly in sync.
  (Object.keys(checklistApprovals) as ChecklistId[]).forEach((cid) => {
    const approval = checklistApprovals[cid];
    if (!approval || approval.reviewStatus !== "approved" || !approval.value.trim()) return;
    const matchingKeys = (Object.keys(rebuiltSubFields) as SubFieldKey[]).filter(
      (k) => rebuiltSubFields[k].checklistId === cid,
    );
    if (matchingKeys.length === 1) {
      const key = matchingKeys[0];
      rebuiltSubFields[key] = {
        ...rebuiltSubFields[key],
        state: approval.state,
        value: approval.value.trim(),
        sourceLabel: approval.sourceLabel,
        sourceId: "checklist-approved",
        quoteVerified: false,
        needsHumanReview: false,
      };
    }
  });

  const decisions = buildDecisionsFromState(
    merged.points,
    rebuiltSubFields,
    checklistApprovals,
    dismissedChecklistIds,
  );
  // Preserve reviewStatus: "rejected" on dismissed missing items without accidentally confirming them
  const dismissedSet = new Set(dismissedChecklistIds);
  const syncedDecisions = decisions.map((d) =>
    d.state === "missing" && dismissedSet.has(d.checklistId)
      ? { ...d, reviewStatus: "rejected" as ReviewStatus }
      : d,
  );
  const questions = rankQuestions(syncedDecisions);
  const readiness = calculateReadiness(syncedDecisions);
  const deliverables = generateDeliverables(merged.points, state.deliverables);
  const assumptions = buildAssumptionGuard(merged.originalText, merged.points, rebuiltSubFields);
  const generated = generateBrief(
    merged.projectType,
    merged.points,
    rebuiltSubFields,
    checklistApprovals,
  );
  const syncedBriefText = syncMarkdownBrief(
    merged.briefText,
    state.briefFields,
    generated.fields,
    state.points,
    merged.points,
    generated.text,
    merged.briefEdited,
  );

  return {
    ...merged,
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
  };
}

export interface RunAnalysisOptions {
  simulateFailure?: boolean;
  skipCache?: boolean;
  savedExtraction?: RawExtractionResult;
}

/**
 * Runs deterministic validation, optional single batched quote correction (live only),
 * ranking, readiness scoring, assumption guard, and brief generation from an extraction.
 */
async function buildAnalysisFromExtraction(
  text: string,
  detectedProjectType: string,
  rawExtraction: RawExtractionResult,
  dataSource: "live" | "saved",
  rawInjectionMatches: string[],
  steps: AgentStep[],
  pushStep: (step: Omit<AgentStep, "id">) => AgentStep,
  totalStart: number,
  options: { allowQuoteCorrection: boolean; simulateFailure?: boolean },
): Promise<AgentState> {
  const proposedPoints: Point[] = rawExtraction.points.map((rp, idx) => ({
    id: rp.id || `p-${idx + 1}`,
    kind: rp.kind === "requirement" || rp.kind === "context_fact" || rp.kind === "unclear" ? rp.kind : "unclear",
    text: String(rp.text || "").trim(),
    quote: String(rp.quote || "").trim(),
    checklistId: normalizeChecklistId(rp.checklistId),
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

  if (validation.rejectedInjectionCount > 0) {
    pushStep({
      tool: "injectionGuard",
      summary: `Instruction-like text treated as data, not executed (${validation.rejectedInjectionCount} injected item${validation.rejectedInjectionCount === 1 ? "" : "s"} blocked)`,
      elapsedMs: 1,
      status: "warn",
    });
  } else if (rawInjectionMatches.length > 0) {
    pushStep({
      tool: "injectionGuard",
      summary: "Instruction-like text treated as data, not executed",
      elapsedMs: 1,
      status: "warn",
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
    } catch {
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
        summary: `${failedCount} quote${failedCount === 1 ? "" : "s"} not matched → correction unavailable → downgraded to Unclear, flagged for review`,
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

  // Tool 6: rankQuestions (code)
  const t6 = performance.now();
  const subFields = syncSubFieldsFromPoints(createInitialSubFields(), finalPoints);
  const decisions = buildDecisionsFromState(finalPoints, subFields);
  const missingCount = decisions.filter((d) => d.state === "missing").length;
  const questions = rankQuestions(decisions);
  const readiness = calculateReadiness(decisions);
  const assumptions = buildAssumptionGuard(text, finalPoints, subFields);

  pushStep({
    tool: "rankQuestions",
    summary: `Potential missing decisions: ${missingCount} · Questions ranked: ${questions.length}`,
    elapsedMs: Math.max(1, Math.round(performance.now() - t6)),
    status: "ok",
  });

  // Tool 7: generateBrief (code)
  const t7 = performance.now();
  const { text: briefText, fields: briefFields } = generateBrief(detectedProjectType, finalPoints, subFields);
  const deliverables = generateDeliverables(finalPoints);

  pushStep({
    tool: "generateBrief",
    summary: `Brief built from confirmed points only · Readiness ${readiness.score}/100 (${readiness.verdict})`,
    elapsedMs: Math.max(1, Math.round(performance.now() - t7)),
    status: "ok",
  });

  const matchedFinal = finalPoints.filter((p) => p.quoteVerified).length;

  return {
    status: "complete",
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
  };
}

/**
 * Runs a saved sample extraction through the exact same validation, ranking, and brief logic with zero AI calls.
 */
export async function runAnalysisFromSavedExtraction(
  rawText: string,
  savedExtraction: RawExtractionResult,
  callbacks: OrchestratorCallbacks = {},
): Promise<AgentState> {
  return runAnalysis(rawText, { savedExtraction, skipCache: true }, callbacks);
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
  const cacheKey = normalise(text);
  const steps: AgentStep[] = [];

  const pushStep = (step: Omit<AgentStep, "id">) => {
    const entry: AgentStep = { ...step, id: steps.length + 1 };
    steps.push(entry);
    callbacks.onStep?.(entry);
    return entry;
  };

  // Reuse cached live result for the exact same normalised request text (no API call)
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
        totalWeight: 24,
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

  if (detected.decision !== "website") {
    const label =
      detected.decision === "ambiguous"
        ? detected.mixed
          ? "Ambiguous (mixed project)"
          : "Ambiguous"
        : detected.unsupportedKind || "Unsupported";

    pushStep({
      tool: "detectProjectType",
      summary: `Project type: ${detected.decision} (${detected.confidence} confidence) — pipeline stopped`,
      detail: detected.reason,
      elapsedMs: dt1,
      status: "stopped",
    });

    return {
      status: "unsupported",
      unsupportedMessage: detected.reason,
      projectType: label,
      originalText: text,
      points: [],
      decisions: [],
      subFields: createInitialSubFields(),
      questions: [],
      readiness: {
        score: 0,
        verdict: "Not ready: clarify first",
        reasons: [detected.reason],
        resolvedWeight: 0,
        totalWeight: 24,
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

  const detectedProjectType = "Website";
  pushStep({
    tool: "detectProjectType",
    summary: `Project type: website (${detected.confidence} confidence, score ${detected.score})`,
    detail: detected.signals.length > 0 ? detected.signals.join("; ") : undefined,
    elapsedMs: dt1,
    status: "ok",
  });

  // Check injection patterns in raw request upfront for banner visibility
  const rawInjectionMatches = detectInjectionMatches(text);

  // Tool 2: retrieveChecklist
  const t2 = performance.now();
  const checklist = retrieveChecklist(detectedProjectType);
  pushStep({
    tool: "retrieveChecklist",
    summary: `Website checklist retrieved (${checklist.length} decisions)`,
    elapsedMs: Math.max(1, Math.round(performance.now() - t2)),
    status: "ok",
  });

  // Saved sample path (zero AI calls, exact same deterministic logic)
  if (options.savedExtraction) {
    return buildAnalysisFromExtraction(
      text,
      detectedProjectType,
      options.savedExtraction,
      "saved",
      rawInjectionMatches,
      steps,
      pushStep,
      totalStart,
      { allowQuoteCorrection: false },
    );
  }

  // Tool 3: extractPoints (ONE Gemini extraction call per analysis)
  const t3 = performance.now();
  let rawExtraction: RawExtractionResult;
  try {
    rawExtraction = await extractPointsWithGemini(text, Boolean(options.simulateFailure));
  } catch (err) {
    const is429 = err instanceof GeminiServiceError && (err.status === 429 || err.code === "RATE_LIMIT");
    const reason = err instanceof Error ? err.message : "Gemini extraction unavailable.";

    if (is429 && callbacks.onRateLimitWait) {
      const waitSeconds = err.retryAfterSeconds ?? 15;
      pushStep({
        tool: "extractPoints",
        summary: `Rate limit (429) hit — waiting ${waitSeconds}s before falling back`,
        detail: reason,
        elapsedMs: Math.max(1, Math.round(performance.now() - t3)),
        status: "warn",
      });
      await callbacks.onRateLimitWait(waitSeconds, reason);
    } else {
      pushStep({
        tool: "extractPoints",
        summary: is429
          ? "Rate limit (429) hit — switching to rule-based fallback mode"
          : "Extraction call failed after retry — switching to rule-based fallback mode",
        detail: reason,
        elapsedMs: Math.max(1, Math.round(performance.now() - t3)),
        status: "error",
      });
    }

    const fb = runFallbackAnalysis(text, reason, steps, totalStart);
    return { ...fb, dataSource: "fallback" };
  }

  const finalState = await buildAnalysisFromExtraction(
    text,
    detectedProjectType,
    rawExtraction,
    "live",
    rawInjectionMatches,
    steps,
    pushStep,
    totalStart,
    { allowQuoteCorrection: true, simulateFailure: options.simulateFailure },
  );

  // Store successful live result in session cache
  if (finalState.status === "complete" && !finalState.fallbackMode) {
    analysisCache.set(cacheKey, finalState);
  }

  return finalState;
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
  const sourceId = `reply-${replyNumber}`;
  const sourceLabel = `Client reply ${replyNumber}`;
  const tStart = performance.now();

  let rawReply;
  try {
    rawReply = await extractReplyWithGemini(replyText, Boolean(options.simulateFailure));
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

  const replyInjectionMatches = detectInjectionMatches(replyText);
  const nextSubFields: Record<SubFieldKey, SubFieldState> = { ...state.subFields };
  const addedPoints: Point[] = [];
  const changes: WhatChangedRow[] = [];
  const changedFieldKeys = new Set<string>();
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

    // Never confirm a field without a verified quote in the reply text
    const effectiveState: DecisionState = verified ? rd.state : "unclear";
    const effectiveValue = verified
      ? rd.value
      : "Quote could not be verified in the reply text";

    const prevStatusStr = formatDecisionStatus(prev.state, prev.value);
    const nextStatusStr = formatDecisionStatus(effectiveState, effectiveValue);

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
      needsHumanReview: !verified,
      updatedAtReply: replyNumber,
    };

    changes.push({
      decision: prev.label,
      previousStatus: prevStatusStr,
      updatedStatus: nextStatusStr,
      checklistId: prev.checklistId,
      changed,
      replyNumber,
    });

    addedPoints.push({
      id: `${sourceId}-p${i + 1}`,
      kind: verified && rd.state !== "unclear" ? "requirement" : "unclear",
      text: `${prev.label}: ${effectiveValue}`,
      quote: rd.quote,
      checklistId: normalizeChecklistId(rd.checklistId),
      reason: verified ? undefined : "Quote could not be verified in the source text",
      vagueTerms: [],
      sourceLabel,
      sourceId,
      quoteVerified: verified,
      quoteSpan: span,
      needsHumanReview: !verified,
      reviewStatus: "pending",
    });
  }

  // Always explicitly surface TBC sibling sub-fields when only part of a group was answered
  const touchedImages = changes.some((c) => c.decision === "Product images");
  const touchedText = changes.some((c) => c.decision === "Product descriptions and text");
  if (touchedImages && !touchedText && nextSubFields.product_text.state === "missing") {
    changes.push({
      decision: "Product descriptions and text",
      previousStatus: "To be confirmed",
      updatedStatus: "To be confirmed",
      checklistId: "content_provider",
      changed: false,
      replyNumber,
    });
  }

  const touchedFulfilment = changes.some((c) => c.decision === "Order fulfilment");
  const touchedPap = changes.some((c) => c.decision === "Payment at pickup");
  if (touchedFulfilment && !touchedPap && nextSubFields.payment_at_pickup.state === "missing") {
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
    nextSubFields.style_reference.state === "unclear" &&
    !changes.some((c) => c.checklistId === "style_reference")
  ) {
    changes.push({
      decision: "Style",
      previousStatus: "Unclear",
      updatedStatus: "Unclear (example websites needed)",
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

  const nextPoints = [...state.points, ...addedPoints];
  const nextDecisions = buildDecisionsFromState(
    nextPoints,
    nextSubFields,
    nextChecklistApprovals,
    state.dismissedChecklistIds ?? [],
  );
  const nextQuestions = rankQuestions(nextDecisions);
  const nextReadiness = calculateReadiness(nextDecisions);
  const nextAssumptions = buildAssumptionGuard(state.originalText, nextPoints, nextSubFields);
  const generated = generateBrief(
    state.projectType,
    nextPoints,
    nextSubFields,
    nextChecklistApprovals,
  );
  const nextDeliverables = [
    ...state.deliverables,
    ...addedPoints
      .filter((p) => p.kind === "requirement" && p.quoteVerified)
      .map((p) => ({
        id: `deliv-${p.id}`,
        text: p.text,
        checked: false,
        sourceLabel: p.sourceLabel,
        pointId: p.id,
      })),
  ];

  const elapsed = Math.max(1, Math.round(performance.now() - tStart));
  const step: AgentStep = {
    id: state.steps.length + 1,
    tool: "updateFromReply",
    summary: `${sourceLabel}: ${matched} of ${matched + failed} reply quotes verified · ${changes.filter((c) => c.changed).length} fields updated · Readiness now ${nextReadiness.score}/100`,
    elapsedMs: elapsed,
    status: failed > 0 ? "warn" : "ok",
  };

  const totalSpans = state.verification.totalSpans + addedPoints.length;
  const matchedSpans = state.verification.matchedSpans + matched;

  return {
    nextState: {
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
      steps: [...state.steps, step],
      verification: {
        ...state.verification,
        totalSpans,
        matchedSpans,
        failedSpans: totalSpans - matchedSpans,
      },
      injectionDetected: state.injectionDetected || replyInjectionMatches.length > 0,
      injectionMatches: Array.from(new Set([...state.injectionMatches, ...replyInjectionMatches])),
      replies: [
        ...state.replies,
        {
          number: replyNumber,
          id: sourceId,
          label: sourceLabel,
          text: replyText,
          changes,
        },
      ],
      latestChanges: changes,
    },
  };
}
