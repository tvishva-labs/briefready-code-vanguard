import { CATEGORY_LABELS, getChecklistForCategory } from "../data/checklist.ts";
import { buildAssumptionGuard, createInitialSubFields, generateBrief } from "./brief.ts";
import { rankQuestions } from "./ranker.ts";
import { calculateReadiness } from "./readiness.ts";
import { detectInjectionMatches, findVagueHighlights, isPointInjectionLike } from "./validator.ts";
import type { AgentState, AgentStep, Decision, Point, ProjectCategory } from "../types.ts";

/**
 * Deterministic rule-based fallback mode when Gemini fails after 1 retry
 * or when the "Simulate API failure (demo fallback)" toggle is active.
 */
export function runFallbackAnalysis(
  text: string,
  reason: string,
  existingSteps: AgentStep[] = [],
  startTime = performance.now(),
  category: ProjectCategory = "website",
): AgentState {
  const stepStart = performance.now();
  const injectionMatches = detectInjectionMatches(text);
  const vagueHighlights = findVagueHighlights(text);
  const checklist = getChecklistForCategory(category);
  const categoryLabel = CATEGORY_LABELS[category];

  const vaguePoints: Point[] = vagueHighlights
    .map((vh, idx) => ({
      id: `fb-vague-${idx + 1}`,
      kind: "unclear" as const,
      text: `Vague term detected: "${vh.term}" (needs manual review)`,
      quote: vh.term,
      checklistId: (/asap|quickly|soon|no rush/i.test(vh.term)
        ? "deadline"
        : /cheap/i.test(vh.term)
          ? "budget"
          : "style_reference") as Point["checklistId"],
      reason: "Flagged by built-in vague term list during limited rule-based mode.",
      vagueTerms: [vh.term],
      sourceLabel: "Request",
      sourceId: "request",
      quoteVerified: true,
      quoteSpan: { start: vh.start, end: vh.end, sourceId: "request" },
      needsHumanReview: true,
      reviewStatus: "pending" as const,
    }))
    .filter((pt) => !isPointInjectionLike(pt));

  const subFields = createInitialSubFields(category);

  const decisions: Decision[] = checklist.map((item) => ({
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

  const questions = rankQuestions(decisions, category);
  const readiness = calculateReadiness(decisions, category);
  const { text: briefText, fields: briefFields } = generateBrief(
    `${categoryLabel} (manual review)`,
    vaguePoints,
    subFields,
    {},
    category,
  );
  const assumptions = buildAssumptionGuard(text, vaguePoints, subFields, category);

  const elapsedFallback = Math.max(1, Math.round(performance.now() - stepStart));

  const steps: AgentStep[] = [
    ...existingSteps,
    ...(injectionMatches.length > 0
      ? [
          {
            id: existingSteps.length + 1,
            tool: "injectionGuard",
            summary: `Instruction-like text ignored (${injectionMatches.length} phrase(s))`,
            elapsedMs: 1,
            status: "ok" as const,
          },
        ]
      : []),
    {
      id: existingSteps.length + (injectionMatches.length > 0 ? 2 : 1),
      tool: "fallbackMode",
      summary: `Rule-based fallback active: ${vagueHighlights.length} vague terms flagged, ${decisions.length} decisions marked Missing for manual review`,
      detail: reason,
      elapsedMs: elapsedFallback,
      status: "warn",
    },
    {
      id: existingSteps.length + (injectionMatches.length > 0 ? 3 : 2),
      tool: "rankQuestions",
      summary: `Questions ranked: ${questions.length}`,
      elapsedMs: 1,
      status: "ok",
    },
    {
      id: existingSteps.length + (injectionMatches.length > 0 ? 4 : 3),
      tool: "generateBrief",
      summary: "Brief skeleton generated (all fields set to To be confirmed)",
      elapsedMs: 1,
      status: "ok",
    },
  ];

  return {
    status: "complete",
    category,
    projectType: categoryLabel,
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
