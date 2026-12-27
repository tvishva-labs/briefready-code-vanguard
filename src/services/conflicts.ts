import { getChecklistForCategory } from "../data/checklist.ts";
import { isPointInjectionLike, type QuoteSource, verifyQuoteAcrossSources } from "./validator.ts";
import type {
  ChecklistId,
  DependencyRelation,
  IssueEvidenceQuote,
  IssueSeverity,
  IssueType,
  Point,
  ProjectCategory,
  ProjectIssue,
  RawConflictSuggestion,
  SubFieldKey,
  SubFieldState,
} from "../types.ts";

function findSnippetQuote(
  sources: QuoteSource[],
  regex: RegExp,
  decisionId: ChecklistId,
): IssueEvidenceQuote | null {
  for (const src of sources) {
    if (!src.text) continue;
    const match = src.text.match(regex);
    if (!match || !match[0]) continue;
    const verified = verifyQuoteAcrossSources(match[0], [src]);
    if (!verified) continue;
    const replyNumber = src.sourceId.startsWith("reply-")
      ? Number(src.sourceId.replace("reply-", "")) || undefined
      : undefined;
    return {
      quote: verified.matchedQuote,
      sourceType: src.sourceId.startsWith("reply-") ? "reply" : "request",
      sourceId: src.sourceId,
      sourceLabel: src.sourceLabel,
      decisionId,
      replyNumber,
    };
  }
  return null;
}

function getDecisionIdSet(category: ProjectCategory): Set<ChecklistId> {
  return new Set(getChecklistForCategory(category).map((c) => c.id));
}

function mergeIssueStatus(
  candidate: ProjectIssue,
  existingById: Map<string, ProjectIssue>,
): ProjectIssue {
  const prev = existingById.get(candidate.id);
  if (!prev) return candidate;
  // Preserve human resolution so re-running deterministic rules never re-opens a resolved issue.
  if (prev.status === "resolved") {
    return {
      ...candidate,
      status: "resolved",
      resolution: prev.resolution,
      timestamp: prev.timestamp,
    };
  }
  return {
    ...candidate,
    timestamp: prev.timestamp,
  };
}

/**
 * Returns true if any unresolved blocking contradiction exists.
 */
export function hasBlockingOpenContradiction(issues: ProjectIssue[] = []): boolean {
  return issues.some(
    (issue) =>
      issue.status === "open" &&
      issue.type === "contradiction" &&
      issue.severity === "blocking",
  );
}

/**
 * Returns the set of checklist IDs currently involved in an open blocking contradiction.
 */
export function getOpenContradictionChecklistIds(
  issues: ProjectIssue[] = [],
): Set<ChecklistId> {
  const ids = new Set<ChecklistId>();
  for (const issue of issues) {
    if (
      issue.status === "open" &&
      issue.type === "contradiction" &&
      issue.severity === "blocking"
    ) {
      for (const did of issue.involvedDecisionIds) {
        ids.add(did);
      }
    }
  }
  return ids;
}

/**
 * Returns true if an unresolved changed_decision issue exists for the given decision.
 */
export function getOpenChangedDecisions(issues: ProjectIssue[] = []): ProjectIssue[] {
  return issues.filter((i) => i.status === "open" && i.type === "changed_decision");
}

function makeIssue(params: {
  id: string;
  type: IssueType;
  severity: IssueSeverity;
  origin?: "deterministic" | "ai_suggested";
  relationType?: DependencyRelation;
  involvedDecisionIds: ChecklistId[];
  evidenceQuotes: IssueEvidenceQuote[];
  plainLanguageExplanation: string;
  whyItMatters: string;
  clarificationQuestion: string;
  labelA?: string;
  labelB?: string;
  valueA?: string;
  valueB?: string;
  targetChecklistId?: ChecklistId;
  targetSubField?: SubFieldKey;
}): ProjectIssue {
  return {
    id: params.id,
    type: params.type,
    severity: params.severity,
    origin: params.origin ?? "deterministic",
    relationType: params.relationType,
    involvedDecisionIds: Array.from(new Set(params.involvedDecisionIds)),
    evidenceQuotes: params.evidenceQuotes,
    plainLanguageExplanation: params.plainLanguageExplanation,
    whyItMatters: params.whyItMatters,
    clarificationQuestion: params.clarificationQuestion,
    status: "open",
    labelA: params.labelA,
    labelB: params.labelB,
    valueA: params.valueA,
    valueB: params.valueB,
    targetChecklistId: params.targetChecklistId,
    targetSubField: params.targetSubField,
    timestamp: Date.now(),
  };
}

function isConfirmedLike(sf: SubFieldState | undefined): boolean {
  return Boolean(sf && (sf.state === "confirmed" || sf.state === "not_required"));
}

/**
 * Collects distinct confirmed/requested page names from verified points belonging to `pages`.
 */
export function collectPageNames(points: Point[]): { names: string[]; pointIds: string[] } {
  const seen = new Set<string>();
  const names: string[] = [];
  const pointIds: string[] = [];
  const skipPhrases = /\b(one[\s-]?page|single[\s-]?page|separate\s+pages?|multiple\s+pages?)\b/i;

  for (const p of points) {
    if (p.reviewStatus === "rejected" || !p.quoteVerified) continue;
    if (p.checklistId !== "pages") continue;
    if (p.kind === "unclear") continue;
    if (skipPhrases.test(p.quote)) continue;

    // Preserve concise page labels
    const cleaned = p.quote.replace(/\s+pages?$/i, "").trim();
    const label = cleaned
      ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
      : p.text;
    const key = label.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      names.push(label);
      pointIds.push(p.id);
    }
  }

  return { names, pointIds };
}

/**
 * Deterministic category-specific contradiction, tension, and dependency rules.
 * Preserves existing human resolutions and previously accepted AI-suggested/changed-decision issues.
 */
export function detectDeterministicIssues(
  category: ProjectCategory,
  sources: QuoteSource[],
  points: Point[],
  subFields: Partial<Record<SubFieldKey, SubFieldState>>,
  existingIssues: ProjectIssue[] = [],
): ProjectIssue[] {
  const existingById = new Map(existingIssues.map((i) => [i.id, i]));
  const combined = sources.map((s) => s.text).join("\n");
  const validIds = getDecisionIdSet(category);
  const detected: ProjectIssue[] = [];

  const hasLowBudget = /\b(cheap|very\s+low\s+budget|extremely\s+limited|tight\s+budget|minimal\s+budget|low\s+cost|super\s+cheap)\b/i.test(
    combined,
  );
  const hasPremiumOrLargeScope = /\b(premium\s+luxury(?:\s+brand)?|luxury(?:\s+brand)?|complete\s+premium|advanced\s+(?:payment|features?)|inventory\s+management|multiple\s+integrations?|enterprise)\b/i.test(
    combined,
  );
  const hasUrgentDeadline = /\b(launch\s+next\s+week|next\s+week|immediately|urgent(?:ly)?|in\s+[1-5]\s+days?|within\s+a\s+week|by\s+tomorrow|asap)\b/i.test(
    combined,
  );
  const hasNoRush = /\bno\s+rush\b/i.test(combined);
  const hasExtensiveScope = /\b(separate\s+pages|inventory\s+management|customer\s+accounts|advanced\s+payment|complete\s+premium|e-?commerce\s+platform)\b/i.test(
    combined,
  );

  // ---------------- WEBSITE RULES ----------------
  if (category === "website") {
    // 1. One-page / single-page website vs multiple/separate/different pages
    const onePageQ = findSnippetQuote(
      sources,
      /\b(?:(?:one|single|1)[\s-]?page(?:r)?(?:\s+website|\s+site|\s+layout|\s+only)?|(?:just|only)\s+(?:one|a\s+single|1)\s+page(?:\s+website|\s+site)?)\b/i,
      "pages",
    );
    const multiPageQ = findSnippetQuote(
      sources,
      /\b(?:separate|different|multiple|individual|dedicated|several|distinct)\s+(?:[a-z,\s]{0,40}\s+)?pages?\b|\bmulti[\s-]?page(?:\s+website|\s+site)?\b|\b(?:home|about|menu|contact|shop|blog|careers|gallery|services|pricing|faq|portfolio)\s+page\s*(?:,|and|&)\s*(?:[a-z,\s]{0,25}\s*)?(?:home|about|menu|contact|shop|blog|careers|gallery|services|pricing|faq|portfolio)\s+page\b|\bown\s+pages?\b/i,
      "pages",
    );
    const { names: pageNames } = collectPageNames(points);
    if (onePageQ && (multiPageQ || pageNames.length >= 2)) {
      const secondaryEvidence =
        multiPageQ ??
        findSnippetQuote(
          sources,
          new RegExp(`\\b${pageNames[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i"),
          "pages",
        );
      if (secondaryEvidence) {
        const listSummary = pageNames.length > 0 ? ` (${pageNames.join(", ")})` : "";
        detected.push(
          mergeIssueStatus(
            makeIssue({
              id: "det-web-onepage-vs-multipage",
              type: "contradiction",
              severity: "blocking",
              relationType: "conflicts_with",
              involvedDecisionIds: ["pages"],
              evidenceQuotes: [onePageQ, secondaryEvidence],
              plainLanguageExplanation: `The request asks for both a single one-page layout and separate pages${listSummary}.`,
              whyItMatters: "Navigation structure, design effort, and timeline change significantly between a one-page site and a multi-page site.",
              clarificationQuestion: `Should this be a single scrolling page with sections${listSummary}, or separate pages with their own URLs?`,
              labelA: "One-page website",
              labelB: pageNames.length > 0 ? `Separate pages: ${pageNames.join(", ")}` : "Separate pages",
              valueA: "One-page website",
              valueB: pageNames.length > 0 ? pageNames.join(", ") : "Multiple separate pages",
              targetChecklistId: "pages",
              targetSubField: "pages",
            }),
            existingById,
          ),
        );
      }
    }

    // 2. Informational-only website vs online checkout
    const infoOnlyQ = findSnippetQuote(
      sources,
      /\b(?:informational(?:\s+only)?|brochure(?:\s+only)?|display\s+only|showcase\s+only|no\s+online\s+(?:sales|selling|orders?))\s*(?:website|site)?\b/i,
      "order_fulfilment_payment",
    );
    const checkoutQ = findSnippetQuote(
      sources,
      /\b(?:online\s+checkout|shopping\s+cart|add\s+to\s+cart|buy\s+online|accept\s+online\s+payments?)\b/i,
      "order_fulfilment_payment",
    );
    if (infoOnlyQ && checkoutQ) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "det-web-info-vs-checkout",
            type: "contradiction",
            severity: "blocking",
            relationType: "conflicts_with",
            involvedDecisionIds: ["pages", "order_fulfilment_payment"],
            evidenceQuotes: [infoOnlyQ, checkoutQ],
            plainLanguageExplanation: "The request describes an informational-only site while also asking for online checkout or cart functionality.",
            whyItMatters: "Online checkout adds payment security, order handling, and legal/policy requirements beyond a showcase website.",
            clarificationQuestion: "Should the site only showcase information, or do visitors need to pay and check out online?",
            labelA: "Informational only (no checkout)",
            labelB: "Enable online checkout",
            valueA: "Not required",
            valueB: "Online checkout required",
            targetChecklistId: "order_fulfilment_payment",
            targetSubField: "online_payment",
          }),
          existingById,
        ),
      );
    }

    // 3. No login vs mandatory member-only / user account & password access
    // Compatible case: "No login for visitors, only an admin login" MUST NOT be flagged.
    const noLoginQ = findSnippetQuote(
      sources,
      /\b(?:no\s+(?:user\s+|customer\s+)?(?:logins?|sign[\s-]?in|accounts?)(?:\s+(?:needed|required))?|(?:don'?t|do\s+not)\s+need\s+(?:any\s+)?(?:user\s+)?(?:logins?|accounts?|sign[\s-]?in)|without\s+(?:any\s+)?(?:user\s+)?(?:logins?|accounts?|sign[\s-]?in|authentication))\b/i,
      "pages",
    );
    const visitorOnlyNoLoginAdminOnly =
      /\bno\s+(?:login|sign[\s-]?in|accounts?)(?:\s+(?:needed|required))?\s+for\s+(?:visitors?|guests?|public|browsers?|readers?)\b/i.test(
        combined,
      ) &&
      /\bonly\s+(?:an?\s+)?(?:admin|staff|owner|internal|team)\s+(?:login|account|sign[\s-]?in|panel|portal)\b/i.test(
        combined,
      );
    const memberOnlyQ = findSnippetQuote(
      sources,
      /\b(?:members?[\s-]only(?:\s+access|\s+area|\s+pages?)?|require\s+(?:users?\s+to\s+)?log\s?in|mandatory\s+login|(?:each|every|all)\s+(?:user|customer|member|visitor|client)s?\s+(?:should|must|will|needs?\s+to|can)\s+(?:have\s+)?(?:their\s+|an?\s+)?(?:own\s+)?(?:account|login|profile|password)(?:\s+and\s+(?:password|login))?|own\s+account\s+and\s+password|(?:user|customer|member)\s+accounts?\s+(?:with|and)\s+(?:passwords?|logins?|sign[\s-]?in)|create\s+(?:an?\s+)?accounts?\s+(?:and|to)\s+log\s?in|sign\s?up\s+and\s+log\s?in|accounts?\s+with\s+passwords?)\b/i,
      "pages",
    );
    if (noLoginQ && memberOnlyQ && !visitorOnlyNoLoginAdminOnly) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "det-web-nologin-vs-memberonly",
            type: "contradiction",
            severity: "blocking",
            relationType: "conflicts_with",
            involvedDecisionIds: ["pages"],
            evidenceQuotes: [noLoginQ, memberOnlyQ],
            plainLanguageExplanation: "The request excludes user login while also requiring member-only access or individual user accounts.",
            whyItMatters: "User accounts require authentication, password reset, and protected session handling.",
            clarificationQuestion: "Should the site have no user login at all, or do you need individual accounts with passwords?",
            labelA: "No login (all public)",
            labelB: "User accounts / login required",
            valueA: "Public site without user login",
            valueB: "Individual user accounts with login",
            targetChecklistId: "pages",
            targetSubField: "pages",
          }),
          existingById,
        ),
      );
    }

    // 4. Online payment "not required / not needed" vs request to pay online or via UPI/card/gateway
    const webNoPayQ = findSnippetQuote(
      sources,
      /\b(?:no\s+online\s+payments?(?:\s+(?:needed|required))?(?!\s+(?:fee|fees|charge|charges|gateway\s+fee))|online\s+payments?\s+(?:are\s+|is\s+)?not\s+(?:required|needed)|(?:don'?t|do\s+not)\s+(?:need|want|require)\s+(?:any\s+)?online\s+payments?|without\s+(?:any\s+)?online\s+payments?|no\s+payments?\s+(?:on\s+the\s+site|online)(?:\s+(?:needed|required))?)\b/i,
      "order_fulfilment_payment",
    );
    const webPayOnlineReqQ = findSnippetQuote(
      sources,
      /\b(?:(?:customers?|users?|buyers?|visitors?)\s+(?:should|must|can|will|need\s+to)\s+(?:be\s+able\s+to\s+)?pay\s+(?:online|(?:by|via|with|using)\s+(?:upi|gpay|google\s+pay|phonepe|paytm|cards?|credit\s+cards?|debit\s+cards?|net\s?banking|razorpay|stripe|paypal))|must\s+pay\s+online|pay\s+(?:online\s+)?(?:by|via|with|using)\s+(?:upi|gpay|google\s+pay|phonepe|paytm|cards?|credit\s+cards?|debit\s+cards?|net\s?banking|razorpay|stripe|paypal)|accept\s+(?:online\s+payments?|upi|cards?|razorpay|stripe|paypal)|pay\s+online)\b/i,
      "order_fulfilment_payment",
    );
    if (
      (webNoPayQ || subFields.online_payment?.state === "not_required") &&
      webPayOnlineReqQ
    ) {
      const sideA =
        webNoPayQ ?? {
          quote: subFields.online_payment?.value || "Not required",
          sourceType: "request" as const,
          sourceId: "request",
          sourceLabel: subFields.online_payment?.sourceLabel || "Earlier decision",
          decisionId: "order_fulfilment_payment" as const,
        };
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "det-web-nopay-vs-payonline",
            type: "contradiction",
            severity: "blocking",
            relationType: "conflicts_with",
            involvedDecisionIds: ["order_fulfilment_payment"],
            evidenceQuotes: [sideA, webPayOnlineReqQ],
            plainLanguageExplanation: "One statement says online payment is not required while another asks for customers to pay online.",
            whyItMatters: "Payment gateway onboarding, checkout flows, and refund terms depend on whether online payment is enabled.",
            clarificationQuestion: "Should online payment be turned off completely, or do you want customers to pay online?",
            labelA: "Online payment not required",
            labelB: "Accept online payment",
            valueA: "Not required",
            valueB: "Online payment enabled",
            targetChecklistId: "order_fulfilment_payment",
            targetSubField: "online_payment",
          }),
          existingById,
        ),
      );
    }

    // Dependencies (Website)
    const bookingQ = findSnippetQuote(sources, /\bonline\s+(?:booking|appointments?|reservations?|table\s+booking)\b/i, "order_fulfilment_payment");
    if (bookingQ && !isConfirmedLike(subFields.order_fulfilment)) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "dep-web-booking-workflow",
            type: "dependency",
            severity: "info",
            relationType: "requires",
            involvedDecisionIds: ["order_fulfilment_payment"],
            evidenceQuotes: [bookingQ],
            plainLanguageExplanation: "Online booking requires a defined booking workflow and availability management.",
            whyItMatters: "Without slot rules and confirmation handling, visitors could double-book or submit unhandled requests.",
            clarificationQuestion: "How should booking availability, time slots, and confirmations be managed?",
            targetChecklistId: "order_fulfilment_payment",
            targetSubField: "order_fulfilment",
          }),
          existingById,
        ),
      );
    }

    const orderingQ = findSnippetQuote(sources, /\bplace\s+orders?\s+online\b|\bonline\s+ordering\b/i, "order_fulfilment_payment");
    if (orderingQ && (!isConfirmedLike(subFields.order_fulfilment) || !isConfirmedLike(subFields.online_payment))) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "dep-web-ordering-process",
            type: "dependency",
            severity: "info",
            relationType: "requires",
            involvedDecisionIds: ["order_fulfilment_payment"],
            evidenceQuotes: [orderingQ],
            plainLanguageExplanation: "Online ordering requires deciding both the payment method and the fulfilment option (delivery or pickup).",
            whyItMatters: "Whether customers pay online or at pickup, and whether orders are picked up or delivered, drives checkout and logistics.",
            clarificationQuestion: "Once a customer places an order online, how will they pay and will it be store pickup or delivery?",
            targetChecklistId: "order_fulfilment_payment",
            targetSubField: "order_fulfilment",
          }),
          existingById,
        ),
      );
    }

    const onlinePayQ = findSnippetQuote(sources, /\b(?:online\s+payments?|pay\s+online|upi|credit\s+cards?|debit\s+cards?|razorpay|stripe)\b/i, "order_fulfilment_payment");
    if (onlinePayQ && subFields.online_payment?.state !== "not_required" && !/razorpay|stripe|paypal|cashfree|paytm/i.test(combined)) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "dep-web-payment-config",
            type: "dependency",
            severity: "info",
            relationType: "depends_on",
            involvedDecisionIds: ["order_fulfilment_payment"],
            evidenceQuotes: [onlinePayQ],
            plainLanguageExplanation: "Accepting online payments requires choosing and configuring a payment gateway account.",
            whyItMatters: "Merchant verification and gateway fees affect launch timelines and ongoing cost.",
            clarificationQuestion: "Which payment provider (for example Razorpay, Stripe, or Cashfree) will you use?",
            targetChecklistId: "order_fulfilment_payment",
            targetSubField: "online_payment",
          }),
          existingById,
        ),
      );
    }

    const accountQ = findSnippetQuote(sources, /\b(?:customer\s+accounts?|member\s+accounts?|user\s+accounts?|member\s+login)\b/i, "pages");
    if (accountQ && !noLoginQ) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "dep-web-accounts-auth",
            type: "dependency",
            severity: "info",
            relationType: "requires",
            involvedDecisionIds: ["pages"],
            evidenceQuotes: [accountQ],
            plainLanguageExplanation: "Customer accounts require authentication (login, signup, password reset, and secure storage).",
            whyItMatters: "Account security adds backend setup and ongoing maintenance beyond a static website.",
            clarificationQuestion: "How should users sign in (email/password, phone OTP, or Google sign-in)?",
            targetChecklistId: "pages",
            targetSubField: "pages",
          }),
          existingById,
        ),
      );
    }
  }

  // ---------------- MOBILE APP RULES ----------------
  if (category === "mobile_app") {
    const androidOnlyQ = findSnippetQuote(
      sources,
      /\b(?:android[\s-]only|only\s+(?:on|for)\s+android|(?<!not\s)only\s+android(?!\s+(?:and|or)\b)|exclusively\s+(?:on|for)\s+android|just\s+(?:on|for)\s+android)\b/i,
      "target_platforms",
    );
    const iosConflictQ = findSnippetQuote(
      sources,
      /\b(?:ios[\s-]only|iphone[\s-]only|only\s+(?:on|for)\s+(?:ios|iphone|ipad)|(?:should|must|needs?\s+to|has\s+to|will|also)\s+(?:also\s+)?(?:work|run|be\s+available|launch|support)\s+(?:on\s+)?(?:ios|iphone|ipad)|(?:works?|runs?)\s+on\s+(?:ios|iphone|ipad)|support\s+(?:for\s+)?(?:ios|iphone|ipad)|on\s+(?:an?\s+)?(?:ios|iphone|ipad)\s+(?:too|as\s+well)|also\s+(?:need|want)\s+(?:it\s+)?(?:on|for)\s+(?:ios|iphone|ipad))\b/i,
      "target_platforms",
    );
    const iosOnlyQ = findSnippetQuote(
      sources,
      /\b(?:ios[\s-]only|iphone[\s-]only|only\s+(?:on|for)\s+(?:ios|iphone)|exclusively\s+(?:on|for)\s+(?:ios|iphone))\b/i,
      "target_platforms",
    );
    const androidConflictQ = findSnippetQuote(
      sources,
      /\b(?:(?:should|must|needs?\s+to|has\s+to|will|also)\s+(?:also\s+)?(?:work|run|be\s+available|launch|support)\s+(?:on\s+)?android|(?:works?|runs?)\s+on\s+android|support\s+(?:for\s+)?android|on\s+android\s+(?:too|as\s+well)|also\s+(?:need|want)\s+(?:it\s+)?(?:on|for)\s+android)\b/i,
      "target_platforms",
    );
    const isDeferredIosPhase =
      /\b(?:iphone|ios)\s+(?:later|in\s+phase\s*2|phase\s*2|afterwards|next\s+phase|down\s+the\s+road|eventually)\b/i.test(
        combined,
      ) && !/\bios[\s-]only\b/i.test(combined);
    const isDeferredAndroidPhase =
      /\bandroid\s+(?:later|in\s+phase\s*2|phase\s*2|afterwards|next\s+phase|down\s+the\s+road|eventually)\b/i.test(
        combined,
      ) && !/\bandroid[\s-]only\b/i.test(combined);

    if (androidOnlyQ && iosConflictQ && !isDeferredIosPhase) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "det-mob-android-only-vs-ios-only",
            type: "contradiction",
            severity: "blocking",
            relationType: "conflicts_with",
            involvedDecisionIds: ["target_platforms"],
            evidenceQuotes: [androidOnlyQ, iosConflictQ],
            plainLanguageExplanation: "The request states Android-only while also asking for iOS/iPhone support.",
            whyItMatters: "Target platforms determine the tech stack, store accounts, QA effort, and budget.",
            clarificationQuestion: "Should the app launch on Android only, iOS only, or both platforms?",
            labelA: "Android only",
            labelB: "Both Android and iOS",
            valueA: "Android only",
            valueB: "Android and iOS",
            targetChecklistId: "target_platforms",
            targetSubField: "target_platforms",
          }),
          existingById,
        ),
      );
    } else if (iosOnlyQ && androidConflictQ && !isDeferredAndroidPhase) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "det-mob-ios-only-vs-android",
            type: "contradiction",
            severity: "blocking",
            relationType: "conflicts_with",
            involvedDecisionIds: ["target_platforms"],
            evidenceQuotes: [iosOnlyQ, androidConflictQ],
            plainLanguageExplanation: "The request states iOS/iPhone-only while also asking for Android support.",
            whyItMatters: "Target platforms determine the tech stack, store accounts, QA effort, and budget.",
            clarificationQuestion: "Should the app launch on iOS only, Android only, or both platforms?",
            labelA: "iOS only",
            labelB: "Both iOS and Android",
            valueA: "iOS only",
            valueB: "Android and iOS",
            targetChecklistId: "target_platforms",
            targetSubField: "target_platforms",
          }),
          existingById,
        ),
      );
    }

    const offlineOnlyQ = findSnippetQuote(sources, /\boffline[\s-]only\b|\bno\s+internet\s+required\s+ever\b/i, "backend_data");
    const realtimeSyncQ = findSnippetQuote(sources, /\breal[\s-]?time\s+(?:cloud\s+)?sync(?:ing|hronization)?\b|\blive\s+cloud\s+sync\b/i, "backend_data");
    if (offlineOnlyQ && realtimeSyncQ) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "det-mob-offline-vs-sync",
            type: "contradiction",
            severity: "blocking",
            relationType: "conflicts_with",
            involvedDecisionIds: ["backend_data"],
            evidenceQuotes: [offlineOnlyQ, realtimeSyncQ],
            plainLanguageExplanation: "Offline-only operation directly conflicts with mandatory real-time cloud synchronization.",
            whyItMatters: "Real-time cloud sync requires backend infrastructure, network conflict resolution, and ongoing hosting.",
            clarificationQuestion: "Should data stay strictly local on the device, or sync to the cloud whenever online?",
            labelA: "Offline-only (local device)",
            labelB: "Cloud sync (offline-first)",
            valueA: "Offline-only local storage",
            valueB: "Offline-capable with real-time cloud sync",
            targetChecklistId: "backend_data",
            targetSubField: "backend_data",
          }),
          existingById,
        ),
      );
    }

    const noAccountsQ = findSnippetQuote(
      sources,
      /\b(?:no\s+(?:user\s+|customer\s+)?(?:accounts?|logins?|sign[\s-]?in)(?:\s+(?:needed|required))?|(?:don'?t|do\s+not)\s+need\s+(?:any\s+)?(?:user\s+)?(?:accounts?|logins?|sign[\s-]?in)|without\s+(?:any\s+)?(?:user\s+)?(?:accounts?|logins?|sign[\s-]?in))\b/i,
      "user_accounts",
    );
    const mobVisitorNoLoginAdminOnly =
      /\bno\s+(?:login|sign[\s-]?in|accounts?)(?:\s+(?:needed|required))?\s+for\s+(?:visitors?|guests?|public|customers?)\b/i.test(
        combined,
      ) &&
      /\bonly\s+(?:an?\s+)?(?:admin|staff|owner|internal|team)\s+(?:login|account|sign[\s-]?in)\b/i.test(
        combined,
      );
    const needsAccountsQ = findSnippetQuote(
      sources,
      /\b(?:create\s+(?:an?\s+)?accounts?|sign\s?up\s+and\s+log\s?in|user\s+profiles?|track\s+their\s+progress\s+across\s+devices|cross[\s-]device\s+sync|(?:each|every|all)\s+(?:user|customer|member)s?\s+(?:should|must|will|needs?\s+to|can)\s+(?:have\s+)?(?:their\s+|an?\s+)?(?:own\s+)?(?:account|login|profile|password)(?:\s+and\s+(?:password|login))?|own\s+account\s+and\s+password|accounts?\s+with\s+passwords?|(?<!n't\s)(?<!not\s)(?:must|need\s+to|have\s+to|required\s+to)\s+(?:sign|log)\s?in)\b/i,
      "user_accounts",
    );
    if (noAccountsQ && needsAccountsQ && !mobVisitorNoLoginAdminOnly) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "det-mob-noaccounts-vs-accounts",
            type: "contradiction",
            severity: "blocking",
            relationType: "conflicts_with",
            involvedDecisionIds: ["user_accounts"],
            evidenceQuotes: [noAccountsQ, needsAccountsQ],
            plainLanguageExplanation: "The request states no user accounts while also asking for features that require individual accounts.",
            whyItMatters: "User profiles and cross-device history cannot work without an identity/account mechanism.",
            clarificationQuestion: "Should the app skip accounts completely, or allow optional/required user sign-in?",
            labelA: "No accounts",
            labelB: "Enable user accounts",
            valueA: "Not required",
            valueB: "User accounts enabled",
            targetChecklistId: "user_accounts",
            targetSubField: "user_accounts",
          }),
          existingById,
        ),
      );
    }

    // Dependencies (Mobile App)
    const acctQ = findSnippetQuote(sources, /\b(?:create\s+accounts?|sign\s?up|log\s?in|user\s+accounts?)\b/i, "user_accounts");
    if (acctQ && !noAccountsQ && !isConfirmedLike(subFields.backend_data)) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "dep-mob-accounts-backend",
            type: "dependency",
            severity: "info",
            relationType: "requires",
            involvedDecisionIds: ["user_accounts", "backend_data"],
            evidenceQuotes: [acctQ],
            plainLanguageExplanation: "User accounts require an authentication method and backend/identity infrastructure.",
            whyItMatters: "Account security, data syncing, and password recovery depend on backend setup.",
            clarificationQuestion: "Which sign-in methods and cloud backend should power user accounts?",
            targetChecklistId: "backend_data",
            targetSubField: "backend_data",
          }),
          existingById,
        ),
      );
    }

    const pushQ = findSnippetQuote(sources, /\bpush\s+notifications?\b/i, "core_features");
    if (pushQ && !isConfirmedLike(subFields.backend_data)) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "dep-mob-push-service",
            type: "dependency",
            severity: "info",
            relationType: "requires",
            involvedDecisionIds: ["core_features", "backend_data"],
            evidenceQuotes: [pushQ],
            plainLanguageExplanation: "Push notifications require a notification service (such as Firebase Cloud Messaging / APNs) and backend triggers.",
            whyItMatters: "Delivery rules, opt-in permissions, and backend credentials are needed before launch.",
            clarificationQuestion: "What events should trigger push notifications, and do you have a backend service planned?",
            targetChecklistId: "backend_data",
            targetSubField: "backend_data",
          }),
          existingById,
        ),
      );
    }

    const payQ = findSnippetQuote(sources, /\b(?:in[\s-]?app\s+purchases?|subscriptions?|payments?|pay\s+online)\b/i, "payments");
    if (payQ && subFields.payments?.state !== "not_required") {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "dep-mob-payment-provider",
            type: "dependency",
            severity: "info",
            relationType: "requires",
            involvedDecisionIds: ["payments"],
            evidenceQuotes: [payQ],
            plainLanguageExplanation: "In-app payments require selecting store billing (Play/App Store) or a compliant payment provider.",
            whyItMatters: "App store policies restrict which payment gateways can be used for digital goods and subscriptions.",
            clarificationQuestion: "Are payments for physical goods/services or digital subscriptions (which require store billing)?",
            targetChecklistId: "payments",
            targetSubField: "payments",
          }),
          existingById,
        ),
      );
    }

    const releaseQ = findSnippetQuote(sources, /\b(?:android|ios|play\s?store|app\s?store|beta|launch|publish)\b/i, "store_publishing");
    if (releaseQ && !isConfirmedLike(subFields.store_publishing)) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "dep-mob-store-accounts",
            type: "dependency",
            severity: "info",
            relationType: "blocks",
            involvedDecisionIds: ["store_publishing", "target_platforms"],
            evidenceQuotes: [releaseQ],
            plainLanguageExplanation: "App release requires Google Play and/or Apple Developer accounts and store review preparation.",
            whyItMatters: "Store account approval can take several days to weeks and involves annual/one-time developer fees.",
            clarificationQuestion: "Do you already own Google Play and Apple Developer accounts, or should we guide setup?",
            targetChecklistId: "store_publishing",
            targetSubField: "store_publishing",
          }),
          existingById,
        ),
      );
    }
  }

  // ---------------- E-COMMERCE RULES ----------------
  if (category === "ecommerce") {
    const noOnlinePayQ = findSnippetQuote(
      sources,
      /\b(?:online\s+payments?\s+(?:are\s+|is\s+)?not\s+(?:required|needed)|(?:don'?t|do\s+not)\s+(?:need|want|require)\s+(?:any\s+)?online\s+payments?|no\s+online\s+payments?(?:\s+(?:needed|required))?(?!\s+(?:fee|fees|charge|charges))|without\s+(?:any\s+)?online\s+payments?|no\s+payments?\s+(?:on\s+the\s+site|online)(?:\s+(?:needed|required))?|cod\s+only|cash\s+on\s+delivery\s+only)\b/i,
      "payment_methods",
    );
    const onlineCheckoutQ = findSnippetQuote(
      sources,
      /\b(?:mandatory\s+online\s+checkout|(?:customers?|users?|buyers?|visitors?)\s+(?:should|must|can|will|need\s+to)\s+(?:be\s+able\s+to\s+)?pay\s+(?:online|(?:by|via|with|using)\s+(?:upi|gpay|google\s+pay|phonepe|paytm|cards?|credit\s+cards?|debit\s+cards?|net\s?banking|razorpay|stripe|paypal))|pay\s+(?:online\s+)?(?:by|via|with|using)\s+(?:upi|gpay|google\s+pay|phonepe|paytm|cards?|credit\s+cards?|debit\s+cards?|net\s?banking|razorpay|stripe|paypal)|accept\s+(?:online\s+payments?|upi|cards?|razorpay|stripe|paypal)|online\s+payment\s+checkout)\b/i,
      "payment_methods",
    );
    if (noOnlinePayQ && onlineCheckoutQ) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "det-ecom-nopay-vs-checkout",
            type: "contradiction",
            severity: "blocking",
            relationType: "conflicts_with",
            involvedDecisionIds: ["payment_methods"],
            evidenceQuotes: [noOnlinePayQ, onlineCheckoutQ],
            plainLanguageExplanation: "The request excludes online payments while also requiring online payment checkout.",
            whyItMatters: "Payment gateway setup, fraud controls, and refund flows depend on whether online payment is enabled.",
            clarificationQuestion: "Should customers pay online at checkout (UPI/cards), or only Cash on Delivery?",
            labelA: "No online payment (COD only)",
            labelB: "Online payment checkout",
            valueA: "Cash on Delivery only (no online payment)",
            valueB: "Online payment enabled at checkout",
            targetChecklistId: "payment_methods",
            targetSubField: "payment_methods",
          }),
          existingById,
        ),
      );
    }

    const noCodQ = findSnippetQuote(sources, /\b(?:no|without|don'?t\s+(?:need|want|offer|accept|allow))\s+(?:cash[\s-]on[\s-]delivery|cod)\b/i, "payment_methods");
    const yesCodQ = findSnippetQuote(sources, /(?<!n't\s)(?<!not\s)\b(?:allow|accept|offer|enable|include|need|want)\s+(?:cash[\s-]on[\s-]delivery|cod)\b/i, "payment_methods");
    if (noCodQ && yesCodQ) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "det-ecom-nocod-vs-cod",
            type: "contradiction",
            severity: "blocking",
            relationType: "conflicts_with",
            involvedDecisionIds: ["payment_methods"],
            evidenceQuotes: [noCodQ, yesCodQ],
            plainLanguageExplanation: "The request both refuses and asks for Cash on Delivery.",
            whyItMatters: "Cash on Delivery changes checkout, order confirmation and cash reconciliation.",
            clarificationQuestion: "Should the store offer Cash on Delivery, and if only for some areas, which ones?",
            labelA: "No Cash on Delivery",
            labelB: "Offer Cash on Delivery",
            valueA: "Cash on Delivery not offered",
            valueB: "Cash on Delivery offered",
            targetChecklistId: "payment_methods",
            targetSubField: "payment_methods",
          }),
          existingById,
        ),
      );
    }

    const noDeliveryQ = findSnippetQuote(sources, /\bno\s+delivery\b|\bpickup\s+only\b|\bno\s+shipping\b/i, "shipping_delivery");
    const shippingQ = findSnippetQuote(sources, /\b(?:courier\s+delivery|shipping\s+zones?|nationwide\s+shipping|ship\s+(?:orders?|products?)|home\s+delivery)\b/i, "shipping_delivery");
    if (noDeliveryQ && shippingQ) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "det-ecom-nodelivery-vs-shipping",
            type: "contradiction",
            severity: "blocking",
            relationType: "conflicts_with",
            involvedDecisionIds: ["shipping_delivery"],
            evidenceQuotes: [noDeliveryQ, shippingQ],
            plainLanguageExplanation: "The request excludes delivery/shipping while also asking for courier delivery or shipping.",
            whyItMatters: "Shipping rates, courier APIs, and service zones are completely different from pickup-only orders.",
            clarificationQuestion: "Will orders be pickup only, courier/shipping delivery, or both?",
            labelA: "No delivery / pickup only",
            labelB: "Shipping & courier delivery",
            valueA: "Store pickup only (no shipping)",
            valueB: "Shipping and courier delivery enabled",
            targetChecklistId: "shipping_delivery",
            targetSubField: "shipping_delivery",
          }),
          existingById,
        ),
      );
    }

    const noInventoryQ = findSnippetQuote(sources, /\bno\s+inventory\s+tracking\b|\bno\s+stock\s+tracking\b/i, "inventory_management");
    const autoStockQ = findSnippetQuote(sources, /\b(?:automatic\s+stock\s+management|real[\s-]?time\s+inventory|auto[\s-]?sync\s+stock|low[\s-]stock\s+alerts?)\b/i, "inventory_management");
    if (noInventoryQ && autoStockQ) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "det-ecom-noinv-vs-autostock",
            type: "contradiction",
            severity: "blocking",
            relationType: "conflicts_with",
            involvedDecisionIds: ["inventory_management"],
            evidenceQuotes: [noInventoryQ, autoStockQ],
            plainLanguageExplanation: "The request states no inventory tracking while also asking for automatic stock management.",
            whyItMatters: "Inventory automation requires SKU rules, warehouse sync, and oversell protection.",
            clarificationQuestion: "Should stock be managed manually with no tracking, or automated per SKU?",
            labelA: "No inventory tracking",
            labelB: "Automated stock management",
            valueA: "Not required",
            valueB: "Automated stock tracking and alerts",
            targetChecklistId: "inventory_management",
            targetSubField: "inventory_management",
          }),
          existingById,
        ),
      );
    }

    // Dependencies (E-commerce)
    const orderQ = findSnippetQuote(sources, /\b(?:add\s+to\s+cart|shopping\s+cart|online\s+orders?|sell\s+\w+)\b/i, "product_catalogue");
    if (orderQ && !isConfirmedLike(subFields.product_catalogue)) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "dep-ecom-order-catalogue",
            type: "dependency",
            severity: "info",
            relationType: "requires",
            involvedDecisionIds: ["product_catalogue"],
            evidenceQuotes: [orderQ],
            plainLanguageExplanation: "Online ordering requires a structured product catalogue (products, prices, and variants).",
            whyItMatters: "SKU count and variant complexity directly drive database design and setup time.",
            clarificationQuestion: "How many products, categories, and variants (size/color) will the store launch with?",
            targetChecklistId: "product_catalogue",
            targetSubField: "product_catalogue",
          }),
          existingById,
        ),
      );
    }

    const payOnlineQ = findSnippetQuote(sources, /\b(?:pay\s+online|online\s+payment|razorpay|stripe|upi|cards?|checkout)\b/i, "payment_methods");
    if (payOnlineQ && !isConfirmedLike(subFields.payment_methods)) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "dep-ecom-checkout-payment",
            type: "dependency",
            severity: "info",
            relationType: "blocks",
            involvedDecisionIds: ["payment_methods"],
            evidenceQuotes: [payOnlineQ],
            plainLanguageExplanation: "Online checkout depends on deciding exact payment methods and gateway credentials.",
            whyItMatters: "Gateways differ in fees, supported payment modes (UPI/cards/COD), and onboarding time.",
            clarificationQuestion: "Which payment methods (UPI, cards, netbanking, COD) and gateway should we integrate?",
            targetChecklistId: "payment_methods",
            targetSubField: "payment_methods",
          }),
          existingById,
        ),
      );
    }

    if (payOnlineQ && !isConfirmedLike(subFields.returns_refunds)) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "dep-ecom-payment-refunds",
            type: "dependency",
            severity: "info",
            relationType: "optional_prerequisite",
            involvedDecisionIds: ["payment_methods", "returns_refunds"],
            evidenceQuotes: [payOnlineQ],
            plainLanguageExplanation: "Accepting online payments requires a clear returns, cancellation, and refund policy.",
            whyItMatters: "Payment gateways and consumer protection rules typically require published refund terms.",
            clarificationQuestion: "What are your return window, cancellation rules, and refund method (original source or store credit)?",
            targetChecklistId: "returns_refunds",
            targetSubField: "returns_refunds",
          }),
          existingById,
        ),
      );
    }

    const delivQ = findSnippetQuote(sources, /\b(?:delivery|shipping|track\s+orders?|order\s+tracking)\b/i, "shipping_delivery");
    if (delivQ && !isConfirmedLike(subFields.shipping_delivery)) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "dep-ecom-delivery-shipping",
            type: "dependency",
            severity: "info",
            relationType: "requires",
            involvedDecisionIds: ["shipping_delivery"],
            evidenceQuotes: [delivQ],
            plainLanguageExplanation: "Order delivery requires shipping zones, delivery fees, and courier/pickup rules.",
            whyItMatters: "Checkout totals and customer notifications cannot be configured without delivery rules.",
            clarificationQuestion: "Which areas do you ship to, how are shipping fees calculated, and which courier do you use?",
            targetChecklistId: "shipping_delivery",
            targetSubField: "shipping_delivery",
          }),
          existingById,
        ),
      );
    }

    const invQ = findSnippetQuote(sources, /\binventory\s+(?:management|tracking|automation)|stock\s+management\b/i, "inventory_management");
    if (invQ && !isConfirmedLike(subFields.inventory_management)) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "dep-ecom-inventory-rules",
            type: "dependency",
            severity: "info",
            relationType: "requires",
            involvedDecisionIds: ["inventory_management"],
            evidenceQuotes: [invQ],
            plainLanguageExplanation: "Inventory automation requires SKU stock data and rules for out-of-stock handling.",
            whyItMatters: "Prevents overselling and decides whether staff update stock in admin or sync from another system.",
            clarificationQuestion: "Will stock be tracked per variant inside the store admin or synced from an external POS/sheet?",
            targetChecklistId: "inventory_management",
            targetSubField: "inventory_management",
          }),
          existingById,
        ),
      );
    }

    const taxQ = findSnippetQuote(sources, /\b(?:gst|tax\s+invoic(?:e|ing)|invoices?)\b/i, "tax_invoicing");
    if (taxQ && !isConfirmedLike(subFields.tax_invoicing)) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "dep-ecom-tax-rules",
            type: "dependency",
            severity: "info",
            relationType: "requires",
            involvedDecisionIds: ["tax_invoicing"],
            evidenceQuotes: [taxQ],
            plainLanguageExplanation: "Tax invoicing requires GST/tax rates, HSN/tax breakdown, and invoice numbering rules.",
            whyItMatters: "Pricing (tax-inclusive vs exclusive) and downloadable PDF invoices must match accounting needs.",
            clarificationQuestion: "Are product prices tax-inclusive or exclusive, and do you need automated GST PDF invoices?",
            targetChecklistId: "tax_invoicing",
            targetSubField: "tax_invoicing",
          }),
          existingById,
        ),
      );
    }
  }

  // ---------------- CROSS-DOMAIN RULES ----------------
  // A. Very low budget vs premium/luxury/large scope -> TENSION (not a direct contradiction!)
  if (hasLowBudget && hasPremiumOrLargeScope && validIds.has("budget")) {
    const budgetQ = findSnippetQuote(
      sources,
      /\b(?:cheap|very\s+low\s+budget|extremely\s+limited|tight\s+budget|minimal\s+budget|low\s+cost|super\s+cheap)\b/i,
      "budget",
    );
    const scopeTargetId: ChecklistId = validIds.has("style_reference")
      ? "style_reference"
      : validIds.has("product_catalogue")
        ? "product_catalogue"
        : "budget";
    const scopeQ = findSnippetQuote(
      sources,
      /\b(?:premium\s+luxury(?:\s+brand)?|luxury(?:\s+brand)?|complete\s+premium|advanced\s+(?:payment|features?)|inventory\s+management|multiple\s+integrations?|enterprise)\b/i,
      scopeTargetId,
    );
    if (budgetQ && scopeQ) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "det-cross-budget-vs-scope",
            type: "tension",
            severity: "warning",
            relationType: "conflicts_with",
            involvedDecisionIds: ["budget", scopeTargetId],
            evidenceQuotes: [budgetQ, scopeQ],
            plainLanguageExplanation: `Low-budget wording ("${budgetQ.quote}") may be in tension with premium or extensive scope ("${scopeQ.quote}").`,
            whyItMatters: "Custom design, integrations, and advanced features increase build cost; priorities help keep MVP inside budget.",
            clarificationQuestion: "What is your maximum budget, and which features are must-have for launch versus Phase 2?",
            labelA: `Prioritize low budget ("${budgetQ.quote}")`,
            labelB: `Prioritize full scope ("${scopeQ.quote}")`,
            valueA: "Keep scope lean to fit low budget",
            valueB: "Full premium/advanced scope (revise budget)",
            targetChecklistId: "budget",
            targetSubField: "budget",
          }),
          existingById,
        ),
      );
    }
  }

  // B. Urgent deadline vs "no rush" -> direct deadline contradiction
  // NOTE: "no rush" alone MUST NOT trigger any conflict!
  if (hasUrgentDeadline && hasNoRush && validIds.has("deadline")) {
    const urgentQ = findSnippetQuote(
      sources,
      /\b(?:launch\s+next\s+week|next\s+week|immediately|urgent(?:ly)?|in\s+[1-5]\s+days?|within\s+a\s+week|by\s+tomorrow|asap)\b/i,
      "deadline",
    );
    const noRushQ = findSnippetQuote(sources, /\bno\s+rush\b/i, "deadline");
    if (urgentQ && noRushQ) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "det-cross-deadline-vs-norush",
            type: "contradiction",
            severity: "blocking",
            relationType: "conflicts_with",
            involvedDecisionIds: ["deadline"],
            evidenceQuotes: [urgentQ, noRushQ],
            plainLanguageExplanation: `The timeline mentions both urgency ("${urgentQ.quote}") and no urgency ("${noRushQ.quote}").`,
            whyItMatters: "Delivery dates determine staffing, scope phasing, and whether a quick MVP is required.",
            clarificationQuestion: "What exact calendar date do you want to launch?",
            labelA: urgentQ.quote,
            labelB: "Flexible timeline (no rush)",
            valueA: urgentQ.quote,
            valueB: "Flexible timeline",
            targetChecklistId: "deadline",
            targetSubField: "deadline",
          }),
          existingById,
        ),
      );
    }
  } else if (hasUrgentDeadline && hasExtensiveScope && validIds.has("deadline")) {
    // C. Extremely short deadline vs extensive scope -> TENSION
    const urgentQ = findSnippetQuote(
      sources,
      /\b(?:launch\s+next\s+week|next\s+week|immediately|urgent(?:ly)?|in\s+[1-5]\s+days?|within\s+a\s+week|by\s+tomorrow|asap)\b/i,
      "deadline",
    );
    const scopeTargetId: ChecklistId = validIds.has("pages")
      ? "pages"
      : validIds.has("inventory_management")
        ? "inventory_management"
        : "deadline";
    const scopeQ = findSnippetQuote(
      sources,
      /\b(?:separate\s+pages|inventory\s+management|customer\s+accounts|advanced\s+payment|complete\s+premium|e-?commerce\s+platform)\b/i,
      scopeTargetId,
    );
    if (urgentQ && scopeQ) {
      detected.push(
        mergeIssueStatus(
          makeIssue({
            id: "det-cross-deadline-vs-scope",
            type: "tension",
            severity: "warning",
            relationType: "conflicts_with",
            involvedDecisionIds: ["deadline", scopeTargetId],
            evidenceQuotes: [urgentQ, scopeQ],
            plainLanguageExplanation: `Urgent timing ("${urgentQ.quote}") may be tight for the requested scope ("${scopeQ.quote}").`,
            whyItMatters: "Phasing features helps hit a tight launch date without cutting quality.",
            clarificationQuestion: "Is your target launch date fixed, or can we release a smaller version first?",
            labelA: `Hit urgent timeline ("${urgentQ.quote}")`,
            labelB: `Full scope first ("${scopeQ.quote}")`,
            valueA: "Phased MVP to hit urgent date",
            valueB: "Full scope with adjusted timeline",
            targetChecklistId: "deadline",
            targetSubField: "deadline",
          }),
          existingById,
        ),
      );
    }
  }

  // Preserve previously accepted AI-suggested issues and changed_decision issues
  const detIds = new Set(detected.map((d) => d.id));
  for (const prev of existingIssues) {
    if (detIds.has(prev.id)) continue;
    if (prev.origin === "ai_suggested" || prev.type === "changed_decision") {
      detected.push(prev);
    }
  }

  return detected;
}

/**
 * Strictly validates AI-suggested conflict pairs against original source text and replies.
 * BOTH quotes must match verbatim (contiguous substring, no fuzzy matching) and reference
 * valid checklist IDs for the current category.
 */
export function verifyAiConflictSuggestions(
  rawSuggestions: RawConflictSuggestion[],
  sources: QuoteSource[],
  category: ProjectCategory,
  existingIssues: ProjectIssue[] = [],
): { accepted: ProjectIssue[]; rejectedCount: number } {
  const validIds = getDecisionIdSet(category);
  const existingIds = new Set(existingIssues.map((i) => i.id));
  const accepted: ProjectIssue[] = [];
  let rejectedCount = 0;

  for (let idx = 0; idx < rawSuggestions.length; idx++) {
    const s = rawSuggestions[idx];
    if (!s || !s.quoteA || !s.quoteB || !s.decisionA || !s.decisionB) {
      rejectedCount += 1;
      continue;
    }
    if (!validIds.has(s.decisionA) || !validIds.has(s.decisionB)) {
      rejectedCount += 1;
      continue;
    }
    if (
      isPointInjectionLike({ text: s.explanation || "", quote: s.quoteA }) ||
      isPointInjectionLike({ text: s.clarificationQuestion || "", quote: s.quoteB })
    ) {
      rejectedCount += 1;
      continue;
    }

    const matchA = verifyQuoteAcrossSources(s.quoteA, sources);
    const matchB = verifyQuoteAcrossSources(s.quoteB, sources);
    if (!matchA || !matchB) {
      rejectedCount += 1;
      continue;
    }
    // Avoid trivial identical quote pairs
    if (
      matchA.sourceId === matchB.sourceId &&
      matchA.span.start === matchB.span.start &&
      matchA.span.end === matchB.span.end
    ) {
      rejectedCount += 1;
      continue;
    }

    // Deduplicate against deterministic issues covering the same decision pair & overlapping quotes
    const normA = matchA.matchedQuote.toLowerCase();
    const normB = matchB.matchedQuote.toLowerCase();
    const alreadyCovered = existingIssues.some((ex) => {
      const exQuotes = ex.evidenceQuotes.map((q) => q.quote.toLowerCase());
      return (
        exQuotes.some((q) => q.includes(normA) || normA.includes(q)) &&
        exQuotes.some((q) => q.includes(normB) || normB.includes(q))
      );
    });
    if (alreadyCovered) {
      continue;
    }

    const issueId = `ai-${category}-${s.decisionA}-${s.decisionB}-${idx + 1}`;
    if (existingIds.has(issueId)) continue;

    accepted.push(
      makeIssue({
        id: issueId,
        type: s.type === "contradiction" ? "contradiction" : "tension",
        severity: s.type === "contradiction" ? "warning" : "info",
        origin: "ai_suggested",
        relationType: "conflicts_with",
        involvedDecisionIds: [s.decisionA, s.decisionB],
        evidenceQuotes: [
          {
            quote: matchA.matchedQuote,
            sourceType: matchA.sourceId.startsWith("reply-") ? "reply" : "request",
            sourceId: matchA.sourceId,
            sourceLabel: matchA.sourceLabel,
            decisionId: s.decisionA,
          },
          {
            quote: matchB.matchedQuote,
            sourceType: matchB.sourceId.startsWith("reply-") ? "reply" : "request",
            sourceId: matchB.sourceId,
            sourceLabel: matchB.sourceLabel,
            decisionId: s.decisionB,
          },
        ],
        plainLanguageExplanation: String(s.explanation || "Potential conflict between two stated requirements.").trim(),
        whyItMatters: String(s.whyItMatters || "AI flagged these statements for human review before confirming scope.").trim(),
        clarificationQuestion: String(s.clarificationQuestion || "Which of these two requirements should take priority?").trim(),
        labelA: matchA.matchedQuote,
        labelB: matchB.matchedQuote,
        valueA: matchA.matchedQuote,
        valueB: matchB.matchedQuote,
        targetChecklistId: s.decisionA,
      }),
    );
    existingIds.add(issueId);
  }

  return { accepted, rejectedCount };
}

/**
 * Creates a changed_decision issue when a verified client reply conflicts with
 * an already-confirmed/not_required decision.
 */
export function createChangedDecisionIssue(params: {
  checklistId: ChecklistId;
  subField: SubFieldKey;
  label: string;
  previousValue: string;
  previousQuote?: string;
  previousSourceId?: string;
  previousSourceLabel?: string;
  proposedValue: string;
  proposedQuote: string;
  replyNumber: number;
  replySourceId: string;
  replySourceLabel: string;
}): ProjectIssue {
  const evidenceQuotes: IssueEvidenceQuote[] = [];
  if (params.previousQuote) {
    evidenceQuotes.push({
      quote: params.previousQuote,
      sourceType: params.previousSourceId?.startsWith("reply-") ? "reply" : "request",
      sourceId: params.previousSourceId || "request",
      sourceLabel: params.previousSourceLabel || "Request",
      decisionId: params.checklistId,
    });
  }
  evidenceQuotes.push({
    quote: params.proposedQuote,
    sourceType: "reply",
    sourceId: params.replySourceId,
    sourceLabel: params.replySourceLabel,
    decisionId: params.checklistId,
    replyNumber: params.replyNumber,
  });

  return {
    id: `chg-${params.checklistId}-${params.subField}-r${params.replyNumber}`,
    type: "changed_decision",
    severity: "warning",
    origin: "deterministic",
    relationType: "conflicts_with",
    involvedDecisionIds: [params.checklistId],
    evidenceQuotes,
    plainLanguageExplanation: `${params.replySourceLabel} changes the previously confirmed "${params.label}" decision from "${params.previousValue}" to "${params.proposedValue}".`,
    whyItMatters: "Replacing confirmed decisions silently can cause scope drift and billing disputes. Human approval is required.",
    clarificationQuestion: `Approve updating "${params.label}" from "${params.previousValue}" to "${params.proposedValue}"?`,
    status: "open",
    previousValue: params.previousValue,
    proposedValue: params.proposedValue,
    labelA: `Keep previous: ${params.previousValue}`,
    labelB: `Approve change: ${params.proposedValue}`,
    valueA: params.previousValue,
    valueB: params.proposedValue,
    targetChecklistId: params.checklistId,
    targetSubField: params.subField,
    replyNumber: params.replyNumber,
    timestamp: Date.now(),
  };
}
