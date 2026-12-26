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

const RETRY_DELAY_MS = 5000;
const REQUEST_TIMEOUT_MS = 25000;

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

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function postJsonWithSingleRetry<T>(
  url: string,
  body: Record<string, unknown>,
  simulateFailure: boolean,
): Promise<T> {
  if (simulateFailure) {
    throw new GeminiServiceError("Simulated API failure toggle is enabled.", "SIMULATED_FAILURE", false, 503);
  }

  let lastError: GeminiServiceError | null = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const authHeaders = await getAuthHeaders();
      recordAiCall();
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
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
        clearTimeout(timeoutId);
      }

      emitGuestUsageFromHeaders(response.headers);

      const contentType = response.headers.get("content-type") || "";
      if (!contentType.includes("application/json")) {
        throw new GeminiServiceError("Server returned non-JSON response.", "BAD_JSON", true, response.status);
      }

      const data = await response.json();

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
        // Never retry on 429, 401, 403, or GUEST_LIMIT.
        const retryable = !is429 && !isAuthOrLimit && (Boolean(data?.retryable) || response.status >= 500);
        throw new GeminiServiceError(message, code, retryable, response.status, retryAfterSeconds);
      }

      return data as T;
    } catch (err) {
      const gemErr =
        err instanceof GeminiServiceError
          ? err
          : (() => {
              if (err instanceof DOMException && err.name === "AbortError") {
                return new GeminiServiceError(
                  "Request timed out. Please check your connection and try again.",
                  "TIMEOUT",
                  true,
                  504,
                );
              }
              if (typeof err === "object" && err && (err as { name?: string }).name === "AbortError") {
                return new GeminiServiceError(
                  "Request timed out. Please check your connection and try again.",
                  "TIMEOUT",
                  true,
                  504,
                );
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
        attempt === 0 &&
        (gemErr.retryable || gemErr.code === "BAD_JSON" || gemErr.code === "EMPTY_RESPONSE");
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
): Promise<RawExtractionResult> {
  const result = await postJsonWithSingleRetry<RawExtractionResult>(
    "/api/gemini/extract",
    {
      text,
      category,
    },
    simulateFailure,
  );

  if (!result || typeof result !== "object" || !Array.isArray(result.points)) {
    throw new GeminiServiceError("Extraction response missing points array.", "BAD_JSON", false, 502);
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
  );

  if (!result || typeof result !== "object" || !Array.isArray(result.decisions)) {
    throw new GeminiServiceError("Reply extraction response missing decisions array.", "BAD_JSON", false, 502);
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
