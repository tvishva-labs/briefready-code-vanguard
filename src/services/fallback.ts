import { CATEGORY_LABELS, getChecklistForCategory } from "../data/checklist.ts";
import { buildAssumptionGuard, createInitialSubFields, generateBrief } from "./brief.ts";
import {
  detectDeterministicIssues,
  getOpenContradictionChecklistIds,
} from "./conflicts.ts";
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
  const issues = detectDeterministicIssues(
    category,
    [{ sourceId: "request", sourceLabel: "Request", text }],
    vaguePoints,
    subFields,
    [],
  );
  const blockedIds = getOpenContradictionChecklistIds(issues);
  const openContradictions = issues.filter(
    (i) => i.status === "open" && i.type === "contradiction",
  ).length;
  const openDeps = issues.filter(
    (i) => i.status === "open" && i.type === "dependency",
  ).length;

  const decisions: Decision[] = checklist.map((item) => {
    const isBlocked = blockedIds.has(item.id);
    return {
      checklistId: item.id,
      label: item.label,
      weight: item.weight,
      state: isBlocked ? "unclear" : "missing",
      summary: isBlocked
        ? "Conflict — needs clarification"
        : "Needs manual review (fallback mode)",
      sourceLabel: isBlocked ? "Conflict check" : "Checklist",
      evidencePointIds: [],
      needsHumanReview: true,
      reviewStatus: "pending",
    };
  });

  const questions = rankQuestions(decisions, category, issues);
  const readiness = calculateReadiness(decisions, category, issues);
  const { text: briefText, fields: briefFields } = generateBrief(
    `${categoryLabel} (manual review)`,
    vaguePoints,
    subFields,
    {},
    category,
    blockedIds,
  );
  const assumptions = buildAssumptionGuard(text, vaguePoints, subFields, category);

  const elapsedFallback = Math.max(1, Math.round(performance.now() - stepStart));

  const steps: AgentStep[] = [...existingSteps];
  const pushStep = (step: Omit<AgentStep, "id">) => {
    steps.push({ id: steps.length + 1, ...step });
  };

  if (injectionMatches.length > 0) {
    pushStep({
      tool: "injectionGuard",
      summary: `Instruction-like text ignored (${injectionMatches.length} phrase(s))`,
      elapsedMs: 1,
      status: "ok",
    });
  }

  pushStep({
    tool: "fallbackMode",
    summary: `Rule-based fallback active: ${vagueHighlights.length} vague terms flagged, ${decisions.length} decisions marked for manual review`,
    detail: reason.startsWith("Demo mode:") ? reason : "Live AI is unavailable. Showing limited rule-based results.",
    elapsedMs: elapsedFallback,
    status: "warn",
  });

  if (issues.length > 0) {
    pushStep({
      tool: "detectConflicts",
      summary: `Conflicts & dependencies: ${openContradictions} contradiction(s), ${openDeps} dependency check(s)`,
      elapsedMs: 1,
      status: openContradictions > 0 ? "warn" : "ok",
    });
  }

  pushStep({
    tool: "rankQuestions",
    summary: `Questions ranked: ${questions.length}`,
    elapsedMs: 1,
    status: "ok",
  });

  pushStep({
    tool: "generateBrief",
    summary:
      blockedIds.size > 0
        ? "Brief skeleton generated (conflicts flagged, remaining fields set to To be confirmed)"
        : "Brief skeleton generated (all fields set to To be confirmed)",
    elapsedMs: 1,
    status: "ok",
  });

  return {
    status: "complete",
    category,
    projectType: categoryLabel,
    originalText: text,
    points: vaguePoints,
    decisions,
    subFields,
    issues,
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
