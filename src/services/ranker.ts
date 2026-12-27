import { CATEGORY_LABELS, getChecklistForCategory } from "../data/checklist.ts";
import type { ChecklistId, Decision, ProjectCategory, ProjectIssue, Question } from "../types.ts";

/**
 * Deterministic question ranker.
 * Open conflict / changed-decision questions appear BEFORE ordinary checklist questions.
 * Tie-breaking: conflict priority, weight (high -> low), Missing before Unclear, checklist order.
 */
export function rankQuestions(
  decisions: Decision[],
  category: ProjectCategory = "website",
  issues: ProjectIssue[] = [],
): Question[] {
  const checklist = getChecklistForCategory(category);
  const orderIndex = new Map<ChecklistId, number>();
  checklist.forEach((item, idx) => orderIndex.set(item.id, idx));

  const checklistById = new Map(checklist.map((item) => [item.id, item]));
  const questions: Question[] = [];
  const coveredConflictIds = new Set<string>();

  // 1. Conflict, changed-decision, and tension questions first
  const priorityIssues = issues
    .filter(
      (i) =>
        i.status === "open" &&
        (i.type === "contradiction" || i.type === "changed_decision" || i.type === "tension"),
    )
    .sort((a, b) => {
      const rank = (t: ProjectIssue["type"]) =>
        t === "contradiction" ? 0 : t === "changed_decision" ? 1 : 2;
      return rank(a.type) - rank(b.type);
    });

  for (const issue of priorityIssues) {
    const primaryId = issue.involvedDecisionIds[0];
    const item = primaryId ? checklistById.get(primaryId) : undefined;
    if (!primaryId || !item) continue;
    coveredConflictIds.add(primaryId);
    const labelPrefix =
      issue.type === "contradiction"
        ? "Conflict"
        : issue.type === "changed_decision"
          ? "Changed decision"
          : "Tension";
    questions.push({
      id: `q-issue-${issue.id}`,
      checklistId: primaryId,
      label: `${labelPrefix}: ${item.label}`,
      weight: item.weight,
      status: "unclear",
      question: issue.clarificationQuestion,
      whyItMatters: issue.whyItMatters,
      checklistOrder: orderIndex.get(primaryId) ?? 99,
      isConflict: true,
      issueId: issue.id,
    });
  }

  // 2. Remaining checklist Missing / Unclear decisions
  for (const decision of decisions) {
    if (decision.reviewStatus === "rejected") continue;
    if (decision.state !== "missing" && decision.state !== "unclear") continue;
    if (coveredConflictIds.has(decision.checklistId)) continue;

    const item = checklistById.get(decision.checklistId);
    if (!item) continue;

    let questionText = item.question;
    if (decision.checklistId === "style_reference" && decision.state === "unclear") {
      questionText =
        category === "mobile_app"
          ? "Can you share two mobile apps you like so we know what style you prefer?"
          : category === "ecommerce"
            ? "Can you share two online stores you like so we know what style you prefer?"
            : "Can you share two websites you like so we know what style you prefer?";
    }

    questions.push({
      id: `q-${item.id}`,
      checklistId: item.id,
      label: item.label,
      weight: item.weight,
      status: decision.state,
      question: questionText,
      whyItMatters: item.whyItMatters,
      checklistOrder: orderIndex.get(item.id) ?? 99,
    });
  }

  return questions.sort((a, b) => {
    const aConf = a.isConflict ? 0 : 1;
    const bConf = b.isConflict ? 0 : 1;
    if (aConf !== bConf) return aConf - bConf;
    if (b.weight !== a.weight) return b.weight - a.weight;
    if (a.status !== b.status) return a.status === "missing" ? -1 : 1;
    return a.checklistOrder - b.checklistOrder;
  });
}

/**
 * Code-template WhatsApp message composer (no AI).
 */
export function composeWhatsAppMessage(
  questions: Question[],
  tone: "friendly" | "formal",
  limit: "top3" | "all",
  category: ProjectCategory = "website",
): string {
  const projectLabel = CATEGORY_LABELS[category].toLowerCase();
  const selected = limit === "top3" ? questions.slice(0, 3) : questions;
  if (selected.length === 0) {
    return tone === "friendly"
      ? `Hi! Thanks for sharing all the details — we have everything we need to prepare your ${projectLabel} plan.`
      : `Hello, thank you for providing the project details. We have everything required to proceed with the ${projectLabel} plan.`;
  }

  const intro =
    tone === "friendly"
      ? `Hi! Thanks for reaching out. To get your ${projectLabel} right the first time, could you help with a few quick questions?`
      : `Hello, thank you for your inquiry. To ensure an accurate scope and timeline for your ${projectLabel}, could you please clarify the following points?`;

  const lines = selected.map((q, i) => `${i + 1}) ${q.question}`);

  const outro =
    tone === "friendly"
      ? "No rush — reply whenever you get a moment and I'll update the brief right away!"
      : "Once you reply, I will update the project brief and share the revised scope for confirmation.";

  return [intro, "", ...lines, "", outro].join("\n");
}

export const MAX_WHATSAPP_URL_LENGTH = 2000;

export interface WhatsAppShareLink {
  url: string | null;
  tooLong: boolean;
  encodedLength: number;
}

/**
 * Builds a safe https://wa.me/?text=... URL from the composed WhatsApp message.
 * Uses the encoded URL length so Tamil/Hindi UTF-8 sequences are measured accurately.
 */
export function buildWhatsAppShareLink(
  message: string,
  hasQuestions: boolean,
  maxLength: number = MAX_WHATSAPP_URL_LENGTH,
): WhatsAppShareLink {
  if (!hasQuestions) {
    return { url: null, tooLong: false, encodedLength: 0 };
  }
  const url = `https://wa.me/?text=${encodeURIComponent(message)}`;
  if (url.length > maxLength) {
    return { url: null, tooLong: true, encodedLength: url.length };
  }
  return { url, tooLong: false, encodedLength: url.length };
}

