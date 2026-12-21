export type PointKind = "requirement" | "context_fact" | "unclear";

export type ReviewStatus = "pending" | "approved" | "rejected";

export type ChecklistId =
  | "budget"
  | "deadline"
  | "pages"
  | "order_fulfilment_payment"
  | "content_provider"
  | "style_reference"
  | "hosting_domain";

export type SubFieldKey =
  | "budget"
  | "deadline"
  | "pages"
  | "online_payment"
  | "order_fulfilment"
  | "payment_at_pickup"
  | "product_images"
  | "product_text"
  | "style_reference"
  | "hosting_domain";

export type DecisionState = "confirmed" | "not_required" | "unclear" | "missing";

export interface QuoteSpan {
  start: number;
  end: number;
  sourceId: string; // "request" or "reply-1", "reply-2", ...
}

export interface Point {
  id: string;
  kind: PointKind;
  text: string;
  quote: string;
  checklistId: ChecklistId | null;
  reason?: string;
  vagueTerms: string[];
  sourceLabel: string; // "Request" | "Client reply 1" | ...
  sourceId: string; // "request" | "reply-1" | ...
  quoteVerified: boolean;
  quoteSpan: QuoteSpan | null;
  needsHumanReview: boolean;
  reviewStatus: ReviewStatus;
  originalKind?: PointKind;
  correctionAttempted?: boolean;
  injectionFlagged?: boolean;
}

export interface ChecklistItem {
  id: ChecklistId;
  label: string;
  weight: number;
  question: string;
  whyItMatters: string;
}

export interface SubFieldState {
  key: SubFieldKey;
  label: string;
  checklistId: ChecklistId;
  state: DecisionState;
  value: string;
  quote?: string;
  sourceLabel?: string;
  sourceId?: string;
  quoteVerified?: boolean;
  needsHumanReview?: boolean;
  updatedAtReply?: number;
}

export interface Decision {
  checklistId: ChecklistId;
  label: string;
  weight: number;
  state: DecisionState;
  summary: string;
  sourceLabel: string;
  evidencePointIds: string[];
  needsHumanReview: boolean;
  reviewStatus: ReviewStatus;
  reason?: string;
}

export interface Question {
  id: string;
  checklistId: ChecklistId;
  label: string;
  weight: number;
  status: "missing" | "unclear";
  question: string;
  whyItMatters: string;
  checklistOrder: number;
}

export interface AgentStep {
  id: number;
  tool: string;
  summary: string;
  detail?: string;
  elapsedMs: number;
  status: "ok" | "warn" | "error" | "stopped";
}

export interface VerificationStats {
  totalSpans: number;
  matchedSpans: number;
  failedSpans: number;
  correctedSpans: number;
  downgradedSpans: number;
}

export interface ReadinessResult {
  score: number;
  verdict: "Not ready: clarify first" | "Almost: ask the top questions" | "Ready to start";
  reasons: string[];
  resolvedWeight: number;
  totalWeight: number;
}

export interface AssumptionGuardItem {
  id: string;
  title: string;
  message: string;
}

export interface WhatChangedRow {
  decision: string;
  previousStatus: string;
  updatedStatus: string;
  checklistId: ChecklistId;
  changed: boolean;
  replyNumber: number;
}

export interface ReplyRecord {
  number: number;
  id: string;
  label: string;
  text: string;
  changes: WhatChangedRow[];
}

export interface DeliverableItem {
  id: string;
  text: string;
  checked: boolean;
  sourceLabel: string;
  pointId: string;
}

export interface BriefField {
  key: string;
  label: string;
  value: string;
  isConfirmed: boolean;
  flashReplyNumber?: number;
}

export interface VagueHighlight {
  term: string;
  start: number;
  end: number;
}

export interface AgentState {
  status: "idle" | "running" | "complete" | "unsupported" | "error";
  unsupportedMessage?: string;
  errorMessage?: string;
  projectType: string;
  originalText: string;
  points: Point[];
  decisions: Decision[];
  subFields: Record<SubFieldKey, SubFieldState>;
  questions: Question[];
  readiness: ReadinessResult;
  assumptions: AssumptionGuardItem[];
  steps: AgentStep[];
  verification: VerificationStats;
  vagueHighlights: VagueHighlight[];
  injectionDetected: boolean;
  injectionMatches: string[];
  fallbackMode: boolean;
  fallbackReason?: string;
  dataSource?: "live" | "cache" | "saved" | "fallback";
  briefText: string;
  briefEdited: boolean;
  briefFields: BriefField[];
  changedFieldKeys: string[];
  deliverables: DeliverableItem[];
  replies: ReplyRecord[];
  latestChanges: WhatChangedRow[];
  totalElapsedMs: number;
}

export interface SampleExpectedDecision {
  checklistId: ChecklistId;
  expectedState: DecisionState;
}

export interface SampleRequest {
  id: string;
  name: string;
  category: string;
  text: string;
  expected: SampleExpectedDecision[];
  suggestedReply?: string;
  isMalicious?: boolean;
  isContradictory?: boolean;
  isMixedLanguage?: boolean;
  savedExtraction?: RawExtractionResult;
}

export interface RawExtractionPoint {
  id: string;
  kind: PointKind;
  text: string;
  quote: string;
  checklistId: ChecklistId | null;
  reason?: string;
  vagueTerms?: string[];
}

export interface RawExtractionResult {
  projectType: string;
  points: RawExtractionPoint[];
}

export interface RawReplyDecision {
  checklistId: ChecklistId;
  subField: SubFieldKey;
  value: string;
  state: "confirmed" | "not_required" | "unclear";
  quote: string;
}

export interface RawReplyExtractionResult {
  decisions: RawReplyDecision[];
}

export interface SelfCheckResult {
  id: string;
  name: string;
  category: "Normalisation" | "Substring" | "Injection" | "Ranker" | "Readiness";
  passed: boolean;
  detail: string;
}

export interface TestLabRowResult {
  sampleId: string;
  sampleName: string;
  status: "pending" | "running" | "done" | "error" | "skipped" | "stopped";
  dataSource?: "live" | "cache" | "saved" | "fallback";
  elapsedMs: number;
  confirmedCount: number;
  quotesMatched: number;
  quotesTotal: number;
  quotesVerifiedPct: number;
  accuracyMatched: number;
  accuracyTotal: number;
  accuracyPct: number;
  fallbackMode: boolean;
  injectionBlocked: boolean;
  failures: string[];
  errorMessage?: string;
}
