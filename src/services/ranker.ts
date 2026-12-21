import { WEBSITE_CHECKLIST } from "../data/checklist.ts";
import type { ChecklistId, Decision, Question } from "../types.ts";

/**
 * Deterministic question ranker.
 * Creates one question for every Missing or Unclear checklist decision.
 * Tie-breaking: weight (high -> low), then Missing before Unclear, then checklist order.
 */
export function rankQuestions(decisions: Decision[]): Question[] {
  const orderIndex = new Map<ChecklistId, number>();
  WEBSITE_CHECKLIST.forEach((item, idx) => orderIndex.set(item.id, idx));

  const checklistById = new Map(WEBSITE_CHECKLIST.map((item) => [item.id, item]));

  const questions: Question[] = [];

  for (const decision of decisions) {
    if (decision.reviewStatus === "rejected") continue;
    if (decision.state !== "missing" && decision.state !== "unclear") continue;

    const item = checklistById.get(decision.checklistId);
    if (!item) continue;

    let questionText = item.question;
    if (decision.checklistId === "style_reference" && decision.state === "unclear") {
      questionText = "Can you share two websites you like so we know what style you prefer?";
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
): string {
  const selected = limit === "top3" ? questions.slice(0, 3) : questions;
  if (selected.length === 0) {
    return tone === "friendly"
      ? "Hi! Thanks for sharing all the details — we have everything we need to prepare your website plan."
      : "Hello, thank you for providing the project details. We have everything required to proceed with the website plan.";
  }

  const intro =
    tone === "friendly"
      ? "Hi! Thanks for reaching out. To get your website right the first time, could you help with a few quick questions?"
      : "Hello, thank you for your inquiry. To ensure an accurate scope and timeline for your website, could you please clarify the following points?";

  const lines = selected.map((q, i) => `${i + 1}) ${q.question}`);

  const outro =
    tone === "friendly"
      ? "No rush — reply whenever you get a moment and I'll update the brief right away!"
      : "Once you reply, I will update the project brief and share the revised scope for confirmation.";

  return [intro, "", ...lines, "", outro].join("\n");
}
