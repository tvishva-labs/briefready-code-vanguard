import type { AgentState, ChecklistId, DecisionState, ProjectIssue } from "../types.ts";

export interface MetricComparison {
  before: number;
  after: number;
  delta: number;
}

export type ComparisonItemKind =
  | "changed"
  | "pending_approval"
  | "new_conflict"
  | "resolved_conflict";

export type ComparisonDirection = "improved" | "regressed" | "neutral";

export interface ReplyComparisonItem {
  id: string;
  label: string;
  previousStatus: string;
  updatedStatus: string;
  kind: ComparisonItemKind;
  direction: ComparisonDirection;
  issueId?: string;
}

export interface ReplyComparisonSummary {
  replyNumber: number;
  readiness: MetricComparison;
  unresolvedConflicts: MetricComparison;
  missingItems: MetricComparison;
  confirmedItems: MetricComparison;
  pendingChangedDecisions: number;
  pendingIssueIds: string[];
  items: ReplyComparisonItem[];
  hasRegression: boolean;
}

function decisionRank(state: DecisionState): number {
  if (state === "confirmed" || state === "not_required") return 2;
  if (state === "unclear") return 1;
  return 0;
}

function formatStateLabel(state: DecisionState, summary?: string): string {
  if (state === "not_required") return "Not required";
  if (state === "confirmed") {
    return summary && summary !== "To be confirmed" ? summary : "Confirmed";
  }
  if (state === "unclear") {
    return summary && summary !== "To be confirmed" ? `Unclear (${summary})` : "Unclear";
  }
  return "Missing (To be confirmed)";
}

function countOpenConflicts(issues: ProjectIssue[] = []): number {
  return issues.filter((i) => i.status === "open" && i.type === "contradiction").length;
}

function countMissing(state: Pick<AgentState, "decisions">): number {
  return state.decisions.filter((d) => d.state === "missing").length;
}

function countConfirmed(state: Pick<AgentState, "decisions">): number {
  return state.decisions.filter(
    (d) => d.state === "confirmed" || d.state === "not_required",
  ).length;
}

function metric(before: number, after: number): MetricComparison {
  return { before, after, delta: after - before };
}

/**
 * Pure deterministic comparison of project state before vs after a client reply is applied.
 * Surfaces both improvements and regressions honestly, and lists changed decisions
 * awaiting human approval as pending.
 */
export function computeReplyComparison(
  before: Pick<AgentState, "readiness" | "decisions" | "issues">,
  after: Pick<AgentState, "readiness" | "decisions" | "issues" | "replies" | "latestChanges">,
): ReplyComparisonSummary {
  const replyNumber = after.replies.length;
  const beforeIssues = before.issues ?? [];
  const afterIssues = after.issues ?? [];

  const readiness = metric(before.readiness.score, after.readiness.score);
  const unresolvedConflicts = metric(
    countOpenConflicts(beforeIssues),
    countOpenConflicts(afterIssues),
  );
  const missingItems = metric(countMissing(before), countMissing(after));
  const confirmedItems = metric(countConfirmed(before), countConfirmed(after));

  const beforeDecisionMap = new Map<ChecklistId, (typeof before.decisions)[number]>(
    before.decisions.map((d) => [d.checklistId, d]),
  );
  const afterDecisionMap = new Map<ChecklistId, (typeof after.decisions)[number]>(
    after.decisions.map((d) => [d.checklistId, d]),
  );

  const beforeOpenConflictIds = new Set(
    beforeIssues
      .filter((i) => i.status === "open" && i.type === "contradiction")
      .map((i) => i.id),
  );
  const afterOpenConflictIds = new Set(
    afterIssues
      .filter((i) => i.status === "open" && i.type === "contradiction")
      .map((i) => i.id),
  );

  const openChangedIssues = afterIssues.filter(
    (i) => i.status === "open" && i.type === "changed_decision",
  );
  const beforeOpenChangedIds = new Set(
    beforeIssues
      .filter((i) => i.status === "open" && i.type === "changed_decision")
      .map((i) => i.id),
  );
  const newChangedIssues = openChangedIssues.filter(
    (i) => !beforeOpenChangedIds.has(i.id),
  );

  const items: ReplyComparisonItem[] = [];
  const coveredChecklistIds = new Set<ChecklistId>();
  const coveredPendingLabels = new Set<string>();

  // 1. Newly introduced open contradictions (always honest regression)
  for (const issue of afterIssues) {
    if (
      issue.status === "open" &&
      issue.type === "contradiction" &&
      !beforeOpenConflictIds.has(issue.id)
    ) {
      items.push({
        id: `conflict-new-${issue.id}`,
        label: issue.labelA && issue.labelB ? `Conflict: ${issue.labelA} vs ${issue.labelB}` : "New conflict",
        previousStatus: "No conflict",
        updatedStatus: issue.plainLanguageExplanation,
        kind: "new_conflict",
        direction: "regressed",
        issueId: issue.id,
      });
    }
  }

  // 2. Conflicts resolved by the reply (improvement)
  for (const issue of beforeIssues) {
    if (
      issue.status === "open" &&
      issue.type === "contradiction" &&
      !afterOpenConflictIds.has(issue.id)
    ) {
      items.push({
        id: `conflict-resolved-${issue.id}`,
        label: issue.labelA && issue.labelB ? `Conflict: ${issue.labelA} vs ${issue.labelB}` : "Conflict",
        previousStatus: "Open conflict",
        updatedStatus: "Resolved",
        kind: "resolved_conflict",
        direction: "improved",
        issueId: issue.id,
      });
    }
  }

  // 3. Newly opened changed_decision items waiting for human approval
  for (const issue of newChangedIssues) {
    const decisionLabel =
      afterDecisionMap.get(issue.involvedDecisionIds[0])?.label ??
      issue.labelA ??
      "Decision";
    coveredPendingLabels.add(decisionLabel.toLowerCase());
    if (issue.involvedDecisionIds[0]) {
      coveredChecklistIds.add(issue.involvedDecisionIds[0]);
    }
    items.push({
      id: `pending-${issue.id}`,
      label: decisionLabel,
      previousStatus: issue.previousValue ?? "Previously confirmed",
      updatedStatus: issue.proposedValue
        ? `Pending approval: ${issue.proposedValue}`
        : "Pending approval",
      kind: "pending_approval",
      direction: "neutral",
      issueId: issue.id,
    });
  }

  // 4. Checklist-level decision changes (captures drops caused by new contradictions too)
  for (const afterDec of after.decisions) {
    const beforeDec = beforeDecisionMap.get(afterDec.checklistId);
    if (!beforeDec) continue;

    const stateChanged = beforeDec.state !== afterDec.state;
    const summaryChanged =
      beforeDec.summary !== afterDec.summary &&
      (afterDec.state === "confirmed" || afterDec.state === "not_required");

    if (!stateChanged && !summaryChanged) continue;

    const bRank = decisionRank(beforeDec.state);
    const aRank = decisionRank(afterDec.state);
    const direction: ComparisonDirection =
      aRank > bRank ? "improved" : aRank < bRank ? "regressed" : "neutral";

    coveredChecklistIds.add(afterDec.checklistId);
    items.push({
      id: `dec-${afterDec.checklistId}`,
      label: afterDec.label,
      previousStatus: formatStateLabel(beforeDec.state, beforeDec.summary),
      updatedStatus: formatStateLabel(afterDec.state, afterDec.summary),
      kind: "changed",
      direction,
    });
  }

  // 5. Fallback for any reply row marked changed or pending that wasn't already covered
  for (let i = 0; i < after.latestChanges.length; i++) {
    const row = after.latestChanges[i];
    const isPendingRow = row.updatedStatus.startsWith("Pending approval:");
    if (isPendingRow && !coveredPendingLabels.has(row.decision.toLowerCase())) {
      coveredPendingLabels.add(row.decision.toLowerCase());
      items.push({
        id: `row-pending-${i}-${row.checklistId}`,
        label: row.decision,
        previousStatus: row.previousStatus,
        updatedStatus: row.updatedStatus,
        kind: "pending_approval",
        direction: "neutral",
      });
      continue;
    }

    if (row.changed && !coveredChecklistIds.has(row.checklistId)) {
      const beforeDec = beforeDecisionMap.get(row.checklistId);
      const afterDec = afterDecisionMap.get(row.checklistId);
      let direction: ComparisonDirection = "neutral";
      if (beforeDec && afterDec) {
        const bRank = decisionRank(beforeDec.state);
        const aRank = decisionRank(afterDec.state);
        direction = aRank > bRank ? "improved" : aRank < bRank ? "regressed" : "neutral";
      }
      items.push({
        id: `row-changed-${i}-${row.checklistId}`,
        label: row.decision,
        previousStatus: row.previousStatus,
        updatedStatus: row.updatedStatus,
        kind: "changed",
        direction,
      });
    }
  }

  const hasRegression =
    readiness.delta < 0 ||
    unresolvedConflicts.delta > 0 ||
    missingItems.delta > 0 ||
    confirmedItems.delta < 0 ||
    items.some((item) => item.direction === "regressed");

  return {
    replyNumber,
    readiness,
    unresolvedConflicts,
    missingItems,
    confirmedItems,
    pendingChangedDecisions: openChangedIssues.length,
    pendingIssueIds: openChangedIssues.map((i) => i.id),
    items,
    hasRegression,
  };
}
