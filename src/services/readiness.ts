import { WEBSITE_CHECKLIST } from "../data/checklist.ts";
import type { Decision, ReadinessResult } from "../types.ts";

/**
 * Deterministic readiness score (0-100):
 * - Confirmed or not_required: 1.0 * weight
 * - Unclear: 0.5 * weight
 * - Missing: 0.0 * weight
 */
export function calculateReadiness(decisions: Decision[]): ReadinessResult {
  const totalWeight = WEBSITE_CHECKLIST.reduce((sum, item) => sum + item.weight, 0);
  let resolvedWeight = 0;

  const gaps: Array<{ label: string; weight: number; state: "missing" | "unclear"; penalty: number }> = [];

  for (const d of decisions) {
    if (d.state === "confirmed" || d.state === "not_required") {
      resolvedWeight += d.weight;
    } else if (d.state === "unclear") {
      resolvedWeight += d.weight * 0.5;
      gaps.push({ label: d.label, weight: d.weight, state: "unclear", penalty: d.weight * 0.5 });
    } else {
      gaps.push({ label: d.label, weight: d.weight, state: "missing", penalty: d.weight });
    }
  }

  const score = totalWeight > 0 ? Math.round((100 * resolvedWeight) / totalWeight) : 0;

  let verdict: ReadinessResult["verdict"];
  if (score < 40) {
    verdict = "Not ready: clarify first";
  } else if (score < 75) {
    verdict = "Almost: ask the top questions";
  } else {
    verdict = "Ready to start";
  }

  gaps.sort((a, b) => {
    if (b.penalty !== a.penalty) return b.penalty - a.penalty;
    if (a.state !== b.state) return a.state === "missing" ? -1 : 1;
    return b.weight - a.weight;
  });

  const reasons =
    gaps.length > 0
      ? gaps.slice(0, 2).map((g) => `${g.label} ${g.state} (weight ${g.weight})`)
      : ["All checklist decisions are confirmed or marked not required."];

  return {
    score,
    verdict,
    reasons,
    resolvedWeight,
    totalWeight,
  };
}
