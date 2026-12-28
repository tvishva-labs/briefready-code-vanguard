import type {
  ProjectCategory,
  RawConflictDetectionResult,
  RawExtractionResult,
  RawReplyExtractionResult,
} from "../types.ts";
import { getChecklistForCategory } from "../data/checklist.ts";
import { getAuthHeaders } from "./projectsApi.ts";

/**
 * Single MODEL constant representing the quota-efficient Flash-Lite Gemini text model.
 * Actual SDK calls execute on the Express server (/api/gemini/*) so the API key
 * remains strictly server-side and never enters the browser bundle.
 */
export const MODEL = "gemini-3.5-flash-lite";

export const LONG_REQUEST_NOTICE_CHARS = 800;
export const CHUNK_THRESHOLD_CHARS = 1500;
export const SHORT_TIMEOUT_MS = 25000;
export const MAX_TIMEOUT_MS = 60000;
const RETRY_DELAY_MS = 5000;
const STREAM_INACTIVITY_TIMEOUT_MS = 25000;

/**
 * Scales client request time-out smoothly from 25s (short inputs) up to 60s (3000-char inputs).
 */
export function computeClientTimeoutMs(inputLength: number): number {
  const clamped = Math.max(0, Math.min(3000, inputLength));
  if (clamped <= 400) return SHORT_TIMEOUT_MS;
  return Math.min(MAX_TIMEOUT_MS, Math.round(SHORT_TIMEOUT_MS + ((clamped - 400) / 2600) * (MAX_TIMEOUT_MS - SHORT_TIMEOUT_MS)));
}

/**
 * Generates a random analysis ID so multi-chunk requests consume exactly 1 free allowance unit.
 */
export function generateAnalysisId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `a_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * Splits text at sentence boundaries into chunks of roughly 700-900 characters.
 * Never splits inside a sentence. If a single sentence exceeds targetMax, it stays intact.
 */
export function splitTextIntoSentenceChunks(
  rawText: string,
  targetMin = 700,
  targetMax = 900,
): string[] {
  const text = rawText.trim();
  if (!text) return [];
  if (text.length <= CHUNK_THRESHOLD_CHARS) return [text];

  // Preserve sentence-ending punctuation (including Hindi danda '।') and split only at whitespace/newlines.
  const sentences = text
    .split(/(?<=[.!?।])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (sentences.length <= 1) return [text];

  const chunks: string[] = [];
  let current = "";

  for (const sentence of sentences) {
    if (!current) {
      current = sentence;
      continue;
    }
    const candidateLen = current.length + 1 + sentence.length;
    if (candidateLen <= targetMax) {
      current = `${current} ${sentence}`;
    } else if (current.length < targetMin && candidateLen <= targetMax + 250) {
      // Avoid tiny leading fragments when staying close to the target band.
      current = `${current} ${sentence}`;
    } else {
      chunks.push(current);
      current = sentence;
    }
  }

  if (current) {
    // Avoid a tiny orphan trailing chunk by merging if reasonable.
    if (chunks.length > 0 && current.length < 220 && chunks[chunks.length - 1].length + 1 + current.length <= 1200) {
      chunks[chunks.length - 1] = `${chunks[chunks.length - 1]} ${current}`;
    } else {
      chunks.push(current);
    }
  }

  return chunks;
}

/**
 * Salvages complete JSON objects from a truncated array payload (mirrors server salvage helper).
 */
export function salvageTruncatedJsonArray(
  rawText: string,
  arrayKey: string,
): { items: unknown[]; projectType?: string; droppedIncomplete: boolean } {
  const trimmed = rawText.trim();
  const cleaned = trimmed.startsWith("```")
    ? trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim()
    : trimmed;

  const projectTypeMatch = cleaned.match(/"projectType"\s*:\s*"((?:\\.|[^"\\])*)"/);
  const projectType = projectTypeMatch
    ? (() => {
        try {
          return JSON.parse(`"${projectTypeMatch[1]}"`) as string;
        } catch {
          return projectTypeMatch[1];
        }
      })()
    : undefined;

  const keyRegex = new RegExp(`"${arrayKey}"\\s*:\\s*\\[`);
  const keyMatch = keyRegex.exec(cleaned);
  if (!keyMatch) {
    return { items: [], projectType, droppedIncomplete: true };
  }

  let idx = keyMatch.index + keyMatch[0].length;
  const len = cleaned.length;
  const items: unknown[] = [];
  let droppedIncomplete = false;

  while (idx < len) {
    while (idx < len && /[\s,]/.test(cleaned[idx])) idx += 1;
    if (idx >= len || cleaned[idx] === "]") break;
    if (cleaned[idx] !== "{") {
      droppedIncomplete = true;
      break;
    }

    const start = idx;
    let depth = 0;
    let inString = false;
    let escaped = false;
    let foundEnd = -1;

    for (let i = start; i < len; i += 1) {
      const ch = cleaned[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === "\\") escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') inString = true;
      else if (ch === "{") depth += 1;
      else if (ch === "}") {
        depth -= 1;
        if (depth === 0) {
          foundEnd = i;
          break;
        }
      }
    }

    if (foundEnd === -1) {
      droppedIncomplete = true;
      break;
    }

    try {
      const obj = JSON.parse(cleaned.slice(start, foundEnd + 1));
      if (obj && typeof obj === "object" && !Array.isArray(obj)) {
        items.push(obj);
      } else {
        droppedIncomplete = true;
      }
    } catch {
      droppedIncomplete = true;
    }
    idx = foundEnd + 1;
  }

  return { items, projectType, droppedIncomplete };
}

let aiCallCount = 0;
const aiCallListeners = new Set<(count: number) => void>();

export function getAiCallCount(): number {
  return aiCallCount;
}

export function subscribeAiCallCount(listener: (count: number) => void): () => void {
  aiCallListeners.add(listener);
  return () => {
    aiCallListeners.delete(listener);
  };
}

function recordAiCall(): void {
  aiCallCount += 1;
  for (const listener of aiCallListeners) {
    listener(aiCallCount);
  }
}

export interface GuestUsageUpdate {
  used: number;
  limit: number;
  remaining: number;
}

const guestUsageListeners = new Set<(usage: GuestUsageUpdate) => void>();

export function subscribeGuestUsage(listener: (usage: GuestUsageUpdate) => void): () => void {
  guestUsageListeners.add(listener);
  return () => {
    guestUsageListeners.delete(listener);
  };
}

function emitGuestUsageFromHeaders(headers: Headers): void {
  const usedRaw = headers.get("x-guest-used");
  const limitRaw = headers.get("x-guest-limit");
  const remRaw = headers.get("x-guest-remaining");
  if (usedRaw === null || limitRaw === null || remRaw === null) return;
  const used = Number(usedRaw);
  const limit = Number(limitRaw);
  const remaining = Number(remRaw);
  if (!Number.isFinite(used) || !Number.isFinite(limit) || !Number.isFinite(remaining)) return;
  const payload = { used, limit, remaining };
  for (const listener of guestUsageListeners) {
    listener(payload);
  }
}

export class GeminiServiceError extends Error {
  code: string;
  retryable: boolean;
  status: number;
  retryAfterSeconds?: number;

  constructor(
    message: string,
    code = "UNKNOWN",
    retryable = false,
    status = 500,
    retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "GeminiServiceError";
    this.code = code;
    this.retryable = retryable;
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export const DEMO_MODE_FALLBACK_REASON = "Demo mode: Simulate API failure is ON";

export function isSimulatedFallbackReason(reason?: string): boolean {
  return Boolean(reason && reason.startsWith("Demo mode:"));
}

export function formatFallbackReason(err: unknown): string {
  if (err instanceof GeminiServiceError) {
    if (err.code === "SIMULATED_FAILURE") {
      return DEMO_MODE_FALLBACK_REASON;
    }
    if (err.status === 429 || err.code === "RATE_LIMIT") {
      return "429 rate limit";
    }
    if (err.code === "MAX_TOKENS") {
      const statusPrefix = err.status > 0 ? `${err.status}: ` : "";
      return `${statusPrefix}Response was cut off (token limit)`;
    }
    if (err.code === "TIMEOUT" || err.status === 504) {
      const msg = err.message.trim();
      if (/time-out after \d+\s*s/i.test(msg)) {
        return err.status > 0 && !msg.startsWith(`${err.status}:`) ? `${err.status}: ${msg}` : msg;
      }
      return err.status > 0 ? `${err.status}: Time-out after 60 s` : "Time-out after 60 s";
    }
    if (err.code === "BAD_JSON") {
      return err.status > 0 ? `${err.status}: Invalid JSON` : "Invalid JSON";
    }
    if (err.code === "NETWORK_ERROR" && (!err.status || err.status === 0)) {
      const msg = err.message.trim();
      return msg && /^network/i.test(msg) ? msg : "Network error";
    }
    const shortMsg = err.message.trim().replace(/\s+/g, " ");
    if (err.status > 0) {
      if (shortMsg.startsWith(`${err.status}:`)) return shortMsg;
      return shortMsg ? `${err.status}: ${shortMsg}` : `HTTP ${err.status}`;
    }
    return shortMsg || "Network error";
  }
  if (err instanceof Error && err.message.trim()) {
    return err.message.trim();
  }
  return "Network error";
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Reads a response body as text while resetting an inactivity timer on every chunk received,
 * so a request that is actively returning data is never aborted mid-stream.
 */
async function readResponseTextWithActivityWatchdog(
  response: Response,
  controller: AbortController,
  timeoutLabel: string,
): Promise<string> {
  const reader = response.body && typeof response.body.getReader === "function"
    ? response.body.getReader()
    : null;
  if (!reader) {
    return response.text();
  }

  const decoder = new TextDecoder();
  let result = "";
  let inactivityTimer: ReturnType<typeof setTimeout> | null = null;
  const resetTimer = () => {
    if (inactivityTimer !== null) clearTimeout(inactivityTimer);
    inactivityTimer = setTimeout(() => controller.abort(), STREAM_INACTIVITY_TIMEOUT_MS);
  };

  resetTimer();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      resetTimer();
      result += decoder.decode(value, { stream: true });
    }
    result += decoder.decode();
    return result;
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new GeminiServiceError(timeoutLabel, "TIMEOUT", true, 504);
    }
    throw err;
  } finally {
    if (inactivityTimer !== null) clearTimeout(inactivityTimer);
  }
}

async function postJsonWithSingleRetry<T>(
  url: string,
  body: Record<string, unknown>,
  simulateFailure: boolean,
  timeoutMs?: number,
): Promise<T> {
  if (simulateFailure) {
    throw new GeminiServiceError(DEMO_MODE_FALLBACK_REASON, "SIMULATED_FAILURE", false, 0);
  }

  const textLength =
    typeof body.text === "string"
      ? body.text.length
      : typeof body.replyText === "string"
        ? body.replyText.length
        : typeof body.sourceText === "string"
          ? body.sourceText.length
          : 0;
  const effectiveTimeoutMs = timeoutMs ?? computeClientTimeoutMs(textLength);
  const timeoutSec = Math.round(effectiveTimeoutMs / 1000);
  const timeoutMessage = `Time-out after ${timeoutSec} s`;

  let lastError: GeminiServiceError | null = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const authHeaders = await getAuthHeaders();
      recordAiCall();
      const controller = new AbortController();
      let timeoutId: ReturnType<typeof setTimeout> | null = setTimeout(
        () => controller.abort(),
        effectiveTimeoutMs,
      );
      let response: Response;
      try {
        response = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...authHeaders,
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
      } finally {
        if (timeoutId !== null) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
      }

      emitGuestUsageFromHeaders(response.headers);

      const contentType = response.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        throw new GeminiServiceError("Invalid JSON", "BAD_JSON", true, response.status);
      }

      const rawText = await readResponseTextWithActivityWatchdog(response, controller, timeoutMessage);
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        throw new GeminiServiceError("Invalid JSON", "BAD_JSON", true, response.status);
      }

      if (!response.ok) {
        const message =
          typeof data?.error === "string"
            ? data.error
            : `Request failed with status ${response.status}`;
        const code = typeof data?.code === "string" ? data.code : "HTTP_ERROR";
        const is429 = response.status === 429 || code === "RATE_LIMIT";
        const isAuthOrLimit =
          code === "GUEST_LIMIT" ||
          code === "AUTH_REQUIRED" ||
          code === "INVALID_TOKEN" ||
          response.status === 401 ||
          response.status === 403;
        if (code === "GUEST_LIMIT" && data?.guestUsage) {
          const gu = data.guestUsage as Partial<GuestUsageUpdate>;
          if (typeof gu.used === "number" && typeof gu.limit === "number" && typeof gu.remaining === "number") {
            for (const listener of guestUsageListeners) {
              listener({ used: gu.used, limit: gu.limit, remaining: gu.remaining });
            }
          }
        }
        const retryAfterSeconds =
          typeof data?.retryAfterSeconds === "number" && data.retryAfterSeconds > 0
            ? Math.ceil(data.retryAfterSeconds)
            : is429
              ? 15
              : undefined;
        // Never retry on 429, 401, 403, GUEST_LIMIT, or MAX_TOKENS (server already retried with bigger budget).
        const serverExplicitNonRetry = data?.retryable === false;
        const retryable =
          !is429 &&
          !isAuthOrLimit &&
          code !== "MAX_TOKENS" &&
          !serverExplicitNonRetry &&
          (Boolean(data?.retryable) || response.status >= 500);
        throw new GeminiServiceError(message, code, retryable, response.status, retryAfterSeconds);
      }

      return data as T;
    } catch (err) {
      const gemErr =
        err instanceof GeminiServiceError
          ? err
          : (() => {
              if (err instanceof DOMException && err.name === "AbortError") {
                return new GeminiServiceError(timeoutMessage, "TIMEOUT", true, 504);
              }
              if (typeof err === "object" && err && (err as { name?: string }).name === "AbortError") {
                return new GeminiServiceError(timeoutMessage, "TIMEOUT", true, 504);
              }
              const maybeAuth = err as { status?: number; code?: string };
              const status = typeof maybeAuth?.status === "number" ? maybeAuth.status : 0;
              const code = typeof maybeAuth?.code === "string" ? maybeAuth.code : "NETWORK_ERROR";
              const nonRetryable = status === 401 || status === 403 || code === "AUTH_REQUIRED" || code === "INVALID_TOKEN";
              const isOffline =
                (typeof navigator !== "undefined" && navigator.onLine === false) ||
                (err instanceof TypeError && /fetch|network/i.test(err.message));
              return new GeminiServiceError(
                isOffline
                  ? "Network connection lost. Check your internet connection and try again."
                  : err instanceof Error
                    ? err.message
                    : "Network error reaching server.",
                code,
                !nonRetryable,
                status,
              );
            })();
      lastError = gemErr;

      const is429 = gemErr.status === 429 || gemErr.code === "RATE_LIMIT";
      const isAuthOrLimit =
        gemErr.code === "GUEST_LIMIT" ||
        gemErr.code === "AUTH_REQUIRED" ||
        gemErr.code === "INVALID_TOKEN" ||
        gemErr.status === 401 ||
        gemErr.status === 403;
      const shouldRetry =
        !is429 &&
        !isAuthOrLimit &&
        gemErr.code !== "MAX_TOKENS" &&
        attempt === 0 &&
        (gemErr.retryable || gemErr.code === "EMPTY_RESPONSE");
      if (shouldRetry) {
        await sleep(RETRY_DELAY_MS);
        continue;
      }
      throw gemErr;
    }
  }

  throw lastError ?? new GeminiServiceError("Gemini request failed after retry.");
}

export async function extractPointsWithGemini(
  text: string,
  simulateFailure = false,
  category: ProjectCategory = "website",
  options?: { analysisId?: string; maxOutputTokens?: number },
): Promise<RawExtractionResult> {
  const payload: Record<string, unknown> = {
    text,
    category,
  };
  if (options?.analysisId) payload.analysisId = options.analysisId;
  if (options?.maxOutputTokens) payload.maxOutputTokens = options.maxOutputTokens;

  const result = await postJsonWithSingleRetry<RawExtractionResult>(
    "/api/gemini/extract",
    payload,
    simulateFailure,
    computeClientTimeoutMs(text.length),
  );

  if (!result || typeof result !== "object" || !Array.isArray(result.points)) {
    throw new GeminiServiceError("Invalid JSON", "BAD_JSON", false, 502);
  }
  const allowedIds = new Set<string>(getChecklistForCategory(category).map((c) => c.id));
  const sanitizedPoints = result.points
    .filter((p) => Boolean(p && typeof p === "object" && typeof p.text === "string" && typeof p.quote === "string"))
    .map((p, idx) => ({
      id: typeof p.id === "string" && p.id.trim() ? p.id : `p${idx + 1}`,
      kind:
        p.kind === "requirement" || p.kind === "context_fact" || p.kind === "unclear"
          ? p.kind
          : ("unclear" as const),
      text: p.text,
      quote: p.quote,
      checklistId: p.checklistId && allowedIds.has(p.checklistId) ? p.checklistId : null,
      reason: typeof p.reason === "string" ? p.reason : "",
      vagueTerms: Array.isArray(p.vagueTerms) ? p.vagueTerms.filter((t): t is string => typeof t === "string") : [],
    }));
  return {
    projectType: typeof result.projectType === "string" ? result.projectType : category,
    points: sanitizedPoints,
    ...(result.truncated ? { truncated: true, salvagedCount: result.salvagedCount ?? sanitizedPoints.length } : {}),
  };
}

export async function correctQuotesWithGemini(
  failedPoints: Array<{ id: string; text: string; quote: string }>,
  sourceText: string,
  simulateFailure = false,
): Promise<Array<{ id: string; quote: string }>> {
  const result = await postJsonWithSingleRetry<{ corrections: Array<{ id: string; quote: string }> }>(
    "/api/gemini/correct-quotes",
    { failedPoints, sourceText },
    simulateFailure,
    computeClientTimeoutMs(sourceText.length),
  );
  if (!result || !Array.isArray(result.corrections)) {
    return [];
  }
  return result.corrections.filter((c) => Boolean(c && typeof c.id === "string" && typeof c.quote === "string"));
}

export async function extractReplyWithGemini(
  replyText: string,
  simulateFailure = false,
  category: ProjectCategory = "website",
): Promise<RawReplyExtractionResult> {
  const result = await postJsonWithSingleRetry<RawReplyExtractionResult>(
    "/api/gemini/extract-reply",
    {
      replyText,
      category,
    },
    simulateFailure,
    computeClientTimeoutMs(replyText.length),
  );

  if (!result || typeof result !== "object" || !Array.isArray(result.decisions)) {
    throw new GeminiServiceError("Invalid JSON", "BAD_JSON", false, 502);
  }
  const allowedIds = new Set<string>(getChecklistForCategory(category).map((c) => c.id));
  const sanitized = result.decisions.filter(
    (d) =>
      Boolean(
        d &&
          typeof d === "object" &&
          typeof d.checklistId === "string" &&
          allowedIds.has(d.checklistId) &&
          typeof d.subField === "string" &&
          typeof d.value === "string" &&
          typeof d.quote === "string" &&
          (d.state === "confirmed" || d.state === "not_required" || d.state === "unclear"),
      ),
  );
  return { decisions: sanitized };
}

export async function detectConflictsWithGemini(
  text: string,
  replies: Array<{ label: string; text: string }> = [],
  simulateFailure = false,
  category: ProjectCategory = "website",
): Promise<RawConflictDetectionResult> {
  const result = await postJsonWithSingleRetry<RawConflictDetectionResult>(
    "/api/gemini/detect-conflicts",
    {
      text,
      replies,
      category,
    },
    simulateFailure,
    computeClientTimeoutMs(text.length),
  );
  if (!result || !Array.isArray(result.suggestions)) {
    return { suggestions: [] };
  }
  const allowedIds = new Set<string>(getChecklistForCategory(category).map((c) => c.id));
  return {
    suggestions: result.suggestions.filter(
      (s) =>
        Boolean(
          s &&
            (s.type === "contradiction" || s.type === "tension") &&
            allowedIds.has(s.decisionA) &&
            allowedIds.has(s.decisionB) &&
            typeof s.quoteA === "string" &&
            typeof s.quoteB === "string",
        ),
    ),
  };
}
