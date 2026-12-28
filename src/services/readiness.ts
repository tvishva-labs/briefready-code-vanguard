import { getCategoryTotalWeight } from "../data/checklist.ts";
import { hasBlockingOpenContradiction } from "./conflicts.ts";
import type { Decision, ProjectCategory, ProjectIssue, ReadinessResult } from "../types.ts";

/**
 * Deterministic readiness score (0-100):
 * - Confirmed or not_required: 1.0 * weight
 * - Unclear: 0.5 * weight
 * - Missing: 0.0 * weight
 * Open blocking contradictions or any missing/unclear checklist decision
 * prevent a "Ready to start" verdict.
 */
export function calculateReadiness(
  decisions: Decision[],
  category?: ProjectCategory,
  issues: ProjectIssue[] = [],
): ReadinessResult {
  const totalWeight = category
    ? getCategoryTotalWeight(category)
    : decisions.reduce((sum, item) => sum + item.weight, 0);
  let resolvedWeight = 0;

  const gaps: Array<{
    label: string;
    weight: number;
    state: "missing" | "unclear";
    penalty: number;
    foundNeedsApproval?: boolean;
  }> = [];

  for (const d of decisions) {
    if (d.state === "confirmed" || d.state === "not_required") {
      resolvedWeight += d.weight;
    } else if (d.state === "unclear") {
      resolvedWeight += d.weight * 0.5;
      gaps.push({ label: d.label, weight: d.weight, state: "unclear", penalty: d.weight * 0.5 });
    } else {
      const foundNeedsApproval =
        d.summary === "Found, needs your approval" ||
        ((d.checklistId === "budget" || d.checklistId === "deadline") &&
          d.evidencePointIds.length > 0 &&
          d.reviewStatus !== "approved");
      gaps.push({
        label: d.label,
        weight: d.weight,
        state: "missing",
        penalty: d.weight,
        foundNeedsApproval,
      });
    }
  }

  const score = totalWeight > 0 ? Math.round((100 * resolvedWeight) / totalWeight) : 0;
  const blockingIssues = issues.filter(
    (i) => i.status === "open" && i.type === "contradiction" && i.severity === "blocking",
  );
  const hasBlocking = hasBlockingOpenContradiction(issues);
  const hasUnresolvedDecision = gaps.length > 0;

  let verdict: ReadinessResult["verdict"];
  if (score < 40) {
    verdict = "Not ready: clarify first";
  } else if (score < 75 || hasBlocking || hasUnresolvedDecision) {
    verdict = "Almost: ask the top questions";
  } else {
    verdict = "Ready to start";
  }

  gaps.sort((a, b) => {
    if (b.penalty !== a.penalty) return b.penalty - a.penalty;
    if (a.state !== b.state) return a.state === "missing" ? -1 : 1;
    return b.weight - a.weight;
  });

  const conflictReasons = blockingIssues.map((issue) =>
    issue.labelA && issue.labelB
      ? `Unresolved contradiction: ${issue.labelA} vs ${issue.labelB}`
      : `Unresolved contradiction: ${issue.plainLanguageExplanation}`,
  );
  const gapReasons = gaps.map((g) =>
    g.foundNeedsApproval
      ? `${g.label}: Found, needs your approval (weight ${g.weight})`
      : `${g.label} ${g.state} (weight ${g.weight})`,
  );

  const reasons =
    conflictReasons.length > 0 || gapReasons.length > 0
      ? [...conflictReasons, ...gapReasons]
      : ["All checklist decisions are confirmed or marked not required."];

  return {
    score,
    verdict,
    reasons,
    resolvedWeight,
    totalWeight,
  };
}
