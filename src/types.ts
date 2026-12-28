export type PointKind = "requirement" | "context_fact" | "unclear";

export type ReviewStatus = "pending" | "approved" | "rejected";

export type ProjectCategory = "website" | "mobile_app" | "ecommerce";

export type WebsiteChecklistId =
  | "budget"
  | "deadline"
  | "pages"
  | "order_fulfilment_payment"
  | "content_provider"
  | "style_reference"
  | "hosting_domain";

export type MobileAppChecklistId =
  | "budget"
  | "deadline"
  | "target_platforms"
  | "core_features"
  | "user_accounts"
  | "backend_data"
  | "payments"
  | "content_provider"
  | "style_reference"
  | "store_publishing";

export type EcommerceChecklistId =
  | "budget"
  | "deadline"
  | "product_catalogue"
  | "payment_methods"
  | "shipping_delivery"
  | "returns_refunds"
  | "inventory_management"
  | "tax_invoicing"
  | "content_provider"
  | "style_reference"
  | "hosting_domain";

export type ChecklistId = WebsiteChecklistId | MobileAppChecklistId | EcommerceChecklistId;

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
  | "hosting_domain"
  // Mobile App subfields
  | "target_platforms"
  | "core_features"
  | "user_accounts"
  | "backend_data"
  | "payments"
  | "store_publishing"
  // E-commerce subfields
  | "product_catalogue"
  | "payment_methods"
  | "shipping_delivery"
  | "returns_refunds"
  | "inventory_management"
  | "tax_invoicing";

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
  originalText?: string;
  originalQuote?: string;
  clarifiedValue?: string;
  draftEvidenceQuote?: string;
  clarifiedByUser?: boolean;
  clarificationFeedback?: string;
  clarificationLabel?: string;
  userNote?: string;
  resolvedByValue?: string;
  resolvedBySource?: string;
  resolvedAt?: number;
  correctionAttempted?: boolean;
  injectionFlagged?: boolean;
}

export interface ChecklistItem {
  id: ChecklistId;
  label: string;
  weight: number;
  question: string;
  whyItMatters: string;
  subFields?: Array<{ key: SubFieldKey; label: string }>;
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
  isConflict?: boolean;
  issueId?: string;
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
  checklistId?: ChecklistId;
  flashReplyNumber?: number;
}

export interface ChecklistApprovalRecord {
  checklistId: ChecklistId;
  value: string;
  state: "confirmed" | "not_required";
  sourceLabel: string;
  reviewStatus: ReviewStatus;
  updatedAt: number;
}

export interface VagueHighlight {
  term: string;
  start: number;
  end: number;
}

export type IssueType = "contradiction" | "tension" | "dependency" | "changed_decision";

export type IssueSeverity = "blocking" | "warning" | "info";

export type IssueOrigin = "deterministic" | "ai_suggested";

export type DependencyRelation =
  | "requires"
  | "depends_on"
  | "blocks"
  | "optional_prerequisite"
  | "conflicts_with";

export type IssueStatus = "open" | "resolved";

export interface IssueEvidenceQuote {
  quote: string;
  sourceType: "request" | "reply" | "checklist";
  sourceId: string;
  sourceLabel: string;
  decisionId: ChecklistId;
  replyNumber?: number;
}

export interface IssueResolution {
  choice:
    | "keep_a"
    | "keep_b"
    | "custom"
    | "dismiss"
    | "confirm_prerequisite"
    | "mark_not_required"
    | "clarify_with_client"
    | "approve_change"
    | "keep_previous";
  resolvedValue?: string;
  decidedBy: "human";
  resolvedAt: number;
}

export interface ProjectIssue {
  id: string;
  type: IssueType;
  severity: IssueSeverity;
  origin: IssueOrigin;
  relationType?: DependencyRelation;
  involvedDecisionIds: ChecklistId[];
  evidenceQuotes: IssueEvidenceQuote[];
  plainLanguageExplanation: string;
  whyItMatters: string;
  clarificationQuestion: string;
  status: IssueStatus;
  resolution?: IssueResolution;
  labelA?: string;
  labelB?: string;
  valueA?: string;
  valueB?: string;
  previousValue?: string;
  proposedValue?: string;
  targetSubField?: SubFieldKey;
  targetChecklistId?: ChecklistId;
  replyNumber?: number;
  timestamp: number;
}

export interface RawConflictSuggestion {
  type: "contradiction" | "tension";
  decisionA: ChecklistId;
  decisionB: ChecklistId;
  quoteA: string;
  quoteB: string;
  explanation: string;
  whyItMatters?: string;
  clarificationQuestion: string;
}

export interface RawConflictDetectionResult {
  suggestions: RawConflictSuggestion[];
}

export type HistoryEventType =
  | "requirement_confirmed"
  | "requirement_edited"
  | "requirement_rejected"
  | "client_reply_received"
  | "conflict_detected"
  | "conflict_resolved"
  | "decision_changed"
  | "category_changed"
  | "project_saved"
  | "project_imported";

export interface ProjectHistoryEvent {
  id?: number;
  eventType: HistoryEventType;
  decisionId?: string | null;
  oldValue?: string | null;
  newValue?: string | null;
  sourceQuote?: string | null;
  sourceLabel?: string | null;
  createdAt: string;
}

export interface SavedProjectSummary {
  id: string;
  name: string;
  category: ProjectCategory;
  readiness: number;
  schemaVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface SavedProjectRecord extends SavedProjectSummary {
  state: AgentState;
}

export interface AgentState {
  status: "idle" | "running" | "complete" | "ambiguous" | "unsupported" | "error";
  unsupportedMessage?: string;
  errorMessage?: string;
  category?: ProjectCategory;
  detectionConfidence?: "high" | "medium" | "low";
  detectionSignals?: string[];
  detectionReason?: string;
  detectionMixed?: boolean;
  unsupportedKind?: string;
  projectType: string;
  originalText: string;
  points: Point[];
  decisions: Decision[];
  subFields: Partial<Record<SubFieldKey, SubFieldState>>;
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
  checklistApprovals?: Partial<Record<ChecklistId, ChecklistApprovalRecord>>;
  dismissedChecklistIds?: ChecklistId[];
  issues?: ProjectIssue[];
  conflictCheckNotice?: string;
  historyEvents?: ProjectHistoryEvent[];
  projectId?: string;
  projectName?: string;
  partialResult?: boolean;
  partialWarning?: string;
  failedChunks?: string[];
}

export interface SampleExpectedDecision {
  checklistId: ChecklistId;
  expectedState: DecisionState;
}

export interface SampleRequest {
  id: string;
  name: string;
  category: string;
  projectCategory?: ProjectCategory;
  text: string;
  expected: SampleExpectedDecision[];
  suggestedReply?: string;
  isMalicious?: boolean;
  isContradictory?: boolean;
  isMixedLanguage?: boolean;
  savedExtraction?: RawExtractionResult;
  savedConflicts?: RawConflictSuggestion[];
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
  truncated?: boolean;
  salvagedCount?: number;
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
  category:
    | "Normalisation"
    | "Substring"
    | "Injection"
    | "Ranker"
    | "Readiness"
    | "ProjectType"
    | "Honesty"
    | "Conflicts"
    | "Persistence";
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
