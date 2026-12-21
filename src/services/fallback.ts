import { WEBSITE_CHECKLIST } from "../data/checklist.ts";
import { buildAssumptionGuard, createInitialSubFields, generateBrief } from "./brief.ts";
import { rankQuestions } from "./ranker.ts";
import { calculateReadiness } from "./readiness.ts";
import { detectInjectionMatches, findVagueHighlights } from "./validator.ts";
import type { AgentState, AgentStep, Decision, Point } from "../types.ts";

/**
 * Deterministic rule-based fallback mode when Gemini fails after 1 retry
 * or when the "Simulate API failure (demo fallback)" toggle is active.
 */
export function runFallbackAnalysis(
  text: string,
  reason: string,
  existingSteps: AgentStep[] = [],
  startTime = performance.now(),
): AgentState {
  const stepStart = performance.now();
  const injectionMatches = detectInjectionMatches(text);
  const vagueHighlights = findVagueHighlights(text);

  const vaguePoints: Point[] = vagueHighlights.map((vh, idx) => ({
    id: `fb-vague-${idx + 1}`,
    kind: "unclear",
    text: `Vague term detected: "${vh.term}" (needs manual review)`,
    quote: vh.term,
    checklistId: /asap|quickly|soon|no rush/i.test(vh.term)
      ? "deadline"
      : /cheap/i.test(vh.term)
        ? "budget"
        : "style_reference",
    reason: "Flagged by built-in vague term list during limited rule-based mode.",
    vagueTerms: [vh.term],
    sourceLabel: "Request",
    sourceId: "request",
    quoteVerified: true,
    quoteSpan: { start: vh.start, end: vh.end, sourceId: "request" },
    needsHumanReview: true,
    reviewStatus: "pending",
  }));

  const subFields = createInitialSubFields();

  const decisions: Decision[] = WEBSITE_CHECKLIST.map((item) => ({
    checklistId: item.id,
    label: item.label,
    weight: item.weight,
    state: "missing",
    summary: "Needs manual review (fallback mode)",
    sourceLabel: "Checklist",
    evidencePointIds: [],
    needsHumanReview: true,
    reviewStatus: "pending",
  }));

  const questions = rankQuestions(decisions);
  const readiness = calculateReadiness(decisions);
  const { text: briefText, fields: briefFields } = generateBrief("Website (manual review)", vaguePoints, subFields);
  const assumptions = buildAssumptionGuard(text, vaguePoints, subFields);

  const elapsedFallback = Math.max(1, Math.round(performance.now() - stepStart));

  const steps: AgentStep[] = [
    ...existingSteps,
    {
      id: existingSteps.length + 1,
      tool: "fallbackMode",
      summary: `Rule-based fallback active: ${vagueHighlights.length} vague terms flagged, ${decisions.length} decisions marked Missing for manual review`,
      detail: reason,
      elapsedMs: elapsedFallback,
      status: "warn",
    },
    {
      id: existingSteps.length + 2,
      tool: "rankQuestions",
      summary: `Questions ranked: ${questions.length}`,
      elapsedMs: 1,
      status: "ok",
    },
    {
      id: existingSteps.length + 3,
      tool: "generateBrief",
      summary: "Brief skeleton generated (all fields set to To be confirmed)",
      elapsedMs: 1,
      status: "ok",
    },
  ];

  return {
    status: "complete",
    projectType: "Website",
    originalText: text,
    points: vaguePoints,
    decisions,
    subFields,
    questions,
    readiness,
    assumptions,
    steps,
    verification: {
      totalSpans: vaguePoints.length,
      matchedSpans: vaguePoints.length,
      failedSpans: 0,
      correctedSpans: 0,
      downgradedSpans: 0,
    },
    vagueHighlights,
    injectionDetected: injectionMatches.length > 0,
    injectionMatches,
    fallbackMode: true,
    fallbackReason: reason,
    briefText,
    briefEdited: false,
    briefFields,
    changedFieldKeys: [],
    deliverables: [],
    replies: [],
    latestChanges: [],
    totalElapsedMs: Math.max(1, Math.round(performance.now() - startTime)),
  };
}
