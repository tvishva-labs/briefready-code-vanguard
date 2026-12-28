import { SAMPLE_REQUESTS } from "../data/samples.ts";
import {
  applyReplyExtraction,
  resolveProjectIssue,
  runAnalysisFromSavedExtraction,
} from "./orchestrator.ts";
import { computeReplyComparison, type ReplyComparisonSummary } from "./replyComparison.ts";
import type { AgentState } from "../types.ts";

export interface JudgeDemoResult {
  state: AgentState;
  replyComparison: ReplyComparisonSummary;
  sampleId: string;
}

/**
 * Builds a complete offline demo from saved sample data (zero AI calls).
 * Includes:
 * - An open conflict (budget vs luxury style / timeline tension)
 * - A resolved conflict recorded in decision history (one-page vs separate pages)
 * - A client reply with Before vs After comparison
 * Never assigns a projectId, so it cannot overwrite or save into the user's projects.
 */
export async function buildJudgeDemo(): Promise<JudgeDemoResult> {
  const sample = SAMPLE_REQUESTS.find((s) => s.id === "contradictory");
  if (!sample?.savedExtraction) {
    throw new Error("Saved demo sample is unavailable.");
  }

  const baseState = await runAnalysisFromSavedExtraction(
    sample.text,
    sample.savedExtraction,
    {},
    "website",
    sample.savedConflicts,
  );

  // Resolve the first pages contradiction so judges see both a resolved conflict and history
  const pagesIssue = (baseState.issues ?? []).find(
    (issue) => issue.type === "contradiction" && issue.involvedDecisionIds.includes("pages"),
  );
  const afterResolution = pagesIssue
    ? resolveProjectIssue(baseState, pagesIssue.id, "keep_b")
    : baseState;

  // Apply a saved client reply so Before vs After comparison renders immediately
  const replyText =
    "Our budget is ₹45,000 maximum and we definitely need it live by March 15, 2027. We already have the domain on GoDaddy.";
  const afterReply = applyReplyExtraction(
    afterResolution,
    replyText,
    {
      decisions: [
        {
          checklistId: "budget",
          subField: "budget",
          value: "₹45,000 maximum",
          state: "confirmed",
          quote: "Our budget is ₹45,000 maximum",
        },
        {
          checklistId: "deadline",
          subField: "deadline",
          value: "March 15, 2027",
          state: "confirmed",
          quote: "March 15, 2027",
        },
        {
          checklistId: "hosting_domain",
          subField: "hosting_domain",
          value: "Domain already on GoDaddy",
          state: "confirmed",
          quote: "already have the domain on GoDaddy",
        },
      ],
    },
    1,
  );

  const replyComparison = computeReplyComparison(afterResolution, afterReply);

  return {
    sampleId: sample.id,
    replyComparison,
    state: {
      ...afterReply,
      projectId: undefined,
      projectName: undefined,
    },
  };
}
