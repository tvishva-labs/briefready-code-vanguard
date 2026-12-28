import { CATEGORY_LABELS, getChecklistForCategory } from "../data/checklist.ts";
import { buildAssumptionGuard, createInitialSubFields, generateBrief } from "./brief.ts";
import {
  detectDeterministicIssues,
  getOpenContradictionChecklistIds,
  parseDeadlineDateFromSentence,
  parseSingleBudgetFromSentence,
  splitSourceSentences,
} from "./conflicts.ts";
import { rankQuestions } from "./ranker.ts";
import { calculateReadiness } from "./readiness.ts";
import {
  detectInjectionMatches,
  findVagueHighlights,
  isPointInjectionLike,
  verifyQuoteSpan,
} from "./validator.ts";
import type { AgentState, AgentStep, ChecklistId, Decision, Point, ProjectCategory } from "../types.ts";

const BUDGET_RANGE_REGEX =
  /(?:₹|rs\.?|inr|\$|usd|€|eur|£|gbp)\s*\d[\d,]*(?:\.\d+)?\s*(?:k|lakhs?|lacs?|crores?)?\s*(?:to|[-–—])\s*(?:₹|rs\.?|inr|\$|usd|€|eur|£|gbp)?\s*\d[\d,]*(?:\.\d+)?\s*(?:k|lakhs?|lacs?|crores?)?/i;

const EXPLICIT_DATE_REGEX =
  /\b(?:20\d{2}-\d{1,2}-\d{1,2}|(?:january|february|march|april|may|june|july|august|september|sept|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec)\.?\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+20\d{2})?|\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?(?:january|february|march|april|may|june|july|august|september|sept|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec)\.?(?:,?\s+20\d{2})?|\d{1,2}\/\d{1,2}\/20\d{2})\b/gi;

const EXPLICIT_PLATFORM_REGEX =
  /\b(?:Android|iOS|iPhone|iPad|Play Store|Google Play|App Store|WordPress|Shopify|WooCommerce|Magento|Webflow|Wix|Squarespace|React Native|Flutter)\b/gi;

function isBudgetSentenceNegated(sentence: string): boolean {
  const cleaned = sentence.replace(/\b(?:no|not)\s+(?:more|less|higher|lower)\s+than\b/gi, " ");
  return /\b(?:don'?t|do\s+not|doesn'?t|does\s+not|didn'?t|did\s+not|can'?t|cannot|won'?t|will\s+not|wouldn'?t|shouldn'?t|never)\s+(?:have|want|need|set|allocate|keep|afford|spend)\b|\bno\s+(?:fixed\s+|set\s+|specific\s+)?budget\s+of\b|\bwithout\s+(?:a\s+)?budget\s+of\b|\bnot\s+(?:a\s+)?budget\s+of\b|\bbudget\s+(?:is\s+)?not\b|\bnot\s+spending\b|\bno\s+money\s+for\b/i.test(
    cleaned,
  );
}

function isDateSentenceNegated(sentence: string): boolean {
  const cleaned = sentence
    .replace(/\b(?:no|not)\s+(?:later|earlier|more|less)\s+than\b/gi, " ")
    .replace(/\bnot\s+after\b/gi, " ");
  return /\b(?:can'?t|cannot|won'?t|will\s+not|don'?t|do\s+not|doesn'?t|does\s+not|didn'?t|did\s+not|couldn'?t|shouldn'?t|unable\s+to|not\s+able\s+to|impossible\s+to|not\s+(?:launching|shipping|delivering|releasing|going\s+live|ready|done|due|by|on|before)|no\s+(?:launch|delivery|release|deadline)\s+(?:by|on|before|until)|never\s+(?:launch|deliver|release)|(?:is|are)\s+not\s+(?:by|on|before|until|\d|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec))\b/i.test(
    cleaned,
  );
}

function isPlatformMentionNegated(clause: string, matchStart: number, matchEnd: number): boolean {
  const prefix = clause.slice(0, matchStart);
  const suffix = clause.slice(matchEnd);
  if (
    /\b(?:not|no|never|without|exclude|excluding|skip|drop|avoid|don'?t|do\s+not|doesn'?t|does\s+not|won'?t|will\s+not|can'?t|cannot|shouldn'?t|isn'?t|aren'?t|nahi)\b/i.test(
      prefix,
    )
  ) {
    return true;
  }
  if (
    /^\s*(?:par|pe)?\s*nahi\b|^\s*(?:is|are)\s+not\s+(?:needed|required|wanted|supported|included)\b|^\s*not\s+(?:needed|required|wanted|supported|included)\b/i.test(
      suffix,
    )
  ) {
    return true;
  }
  return false;
}

function extractRuleBasedFallbackPoints(text: string, category: ProjectCategory): Point[] {
  const validIds = new Set<ChecklistId>(getChecklistForCategory(category).map((c) => c.id));
  const out: Point[] = [];
  const seenKeys = new Set<string>();
  let nextIdx = 1;

  const pushExactPoint = (
    kindLabel: string,
    rawQuote: string,
    checklistId: ChecklistId | null,
    reason: string,
  ) => {
    const trimmed = rawQuote.trim();
    if (!trimmed) return;
    const dedupeKey = `${kindLabel}:${trimmed.toLowerCase()}`;
    if (seenKeys.has(dedupeKey)) return;
    const span = verifyQuoteSpan(trimmed, text);
    if (!span) return;
    const exactQuote = text.slice(span.start, span.end);
    const pt: Point = {
      id: `fb-rule-${nextIdx}`,
      kind: "unclear",
      text: `${kindLabel}: "${exactQuote}" (Needs review)`,
      quote: exactQuote,
      checklistId: checklistId && validIds.has(checklistId) ? checklistId : null,
      reason,
      vagueTerms: [],
      sourceLabel: "Request",
      sourceId: "request",
      quoteVerified: true,
      quoteSpan: { start: span.start, end: span.end, sourceId: "request" },
      needsHumanReview: true,
      reviewStatus: "pending",
    };
    if (isPointInjectionLike(pt)) return;
    seenKeys.add(dedupeKey);
    nextIdx += 1;
    out.push(pt);
  };

  for (const sentence of splitSourceSentences(text)) {
    if (!isBudgetSentenceNegated(sentence)) {
      const rangeMatch = sentence.match(BUDGET_RANGE_REGEX);
      if (rangeMatch?.[0]) {
        pushExactPoint(
          "Budget mentioned",
          rangeMatch[0],
          "budget",
          "Explicit budget range quoted by rule in fallback mode — Needs review before confirming.",
        );
      } else {
        const parsedBudget = parseSingleBudgetFromSentence(sentence);
        if (parsedBudget?.raw) {
          pushExactPoint(
            "Budget mentioned",
            parsedBudget.raw,
            "budget",
            "Explicit budget amount quoted by rule in fallback mode — Needs review before confirming.",
          );
        }
      }
    }

    if (!isDateSentenceNegated(sentence)) {
      const parsedDeadline = parseDeadlineDateFromSentence(sentence);
      if (parsedDeadline?.raw) {
        pushExactPoint(
          "Date mentioned",
          parsedDeadline.raw,
          "deadline",
          "Explicit date quoted by rule in fallback mode — Needs review before confirming.",
        );
      } else {
        for (const dateMatch of sentence.matchAll(EXPLICIT_DATE_REGEX)) {
          if (dateMatch[0]) {
            pushExactPoint(
              "Date mentioned",
              dateMatch[0],
              "deadline",
              "Explicit date quoted by rule in fallback mode — Needs review before confirming.",
            );
          }
        }
      }
    }

    const clauses = sentence.split(/[,;]|\b(?:but|however|while|whereas|instead)\b/i);
    for (const clause of clauses) {
      for (const platMatch of clause.matchAll(EXPLICIT_PLATFORM_REGEX)) {
        const value = platMatch[0];
        const start = platMatch.index ?? 0;
        if (!value || isPlatformMentionNegated(clause, start, start + value.length)) continue;
        pushExactPoint(
          "Platform mentioned",
          value,
          "target_platforms",
          "Explicit platform name quoted by rule in fallback mode — Needs review before confirming.",
        );
      }
    }
  }

  return out;
}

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

  const rulePoints = extractRuleBasedFallbackPoints(text, category);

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

  const fallbackPoints: Point[] = [...rulePoints, ...vaguePoints];

  const subFields = createInitialSubFields(category);
  const issues = detectDeterministicIssues(
    category,
    [{ sourceId: "request", sourceLabel: "Request", text }],
    fallbackPoints,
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
    fallbackPoints,
    subFields,
    {},
    category,
    blockedIds,
  );
  const assumptions = buildAssumptionGuard(text, fallbackPoints, subFields, category);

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
    summary: `Rule-based fallback active: ${rulePoints.length} explicit detail(s) quoted for review, ${vagueHighlights.length} vague term(s) flagged, ${decisions.length} decisions marked for manual review`,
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
    points: fallbackPoints,
    decisions,
    subFields,
    issues,
    questions,
    readiness,
    assumptions,
    steps,
    verification: {
      totalSpans: fallbackPoints.length,
      matchedSpans: fallbackPoints.length,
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
