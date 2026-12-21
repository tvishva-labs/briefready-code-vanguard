import { WEBSITE_CHECKLIST } from "../data/checklist.ts";
import type { RawExtractionResult, RawReplyExtractionResult } from "../types.ts";

/**
 * Single MODEL constant representing the quota-efficient Flash-Lite Gemini text model.
 * Actual SDK calls execute on the Express server (/api/gemini/*) so the API key
 * remains strictly server-side and never enters the browser bundle.
 */
export const MODEL = "gemini-3.5-flash-lite";

const RETRY_DELAY_MS = 5000;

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
      recordAiCall();
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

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
        const retryAfterSeconds =
          typeof data?.retryAfterSeconds === "number" && data.retryAfterSeconds > 0
            ? Math.ceil(data.retryAfterSeconds)
            : is429
              ? 15
              : undefined;
        // On 429, do not hammer the API with an immediate retry — surface countdown to the UI first.
        const retryable = !is429 && (Boolean(data?.retryable) || response.status >= 500);
        throw new GeminiServiceError(message, code, retryable, response.status, retryAfterSeconds);
      }

      return data as T;
    } catch (err) {
      const gemErr =
        err instanceof GeminiServiceError
          ? err
          : new GeminiServiceError(
              err instanceof Error ? err.message : "Network error reaching server.",
              "NETWORK_ERROR",
              true,
              0,
            );
      lastError = gemErr;

      const is429 = gemErr.status === 429 || gemErr.code === "RATE_LIMIT";
      const shouldRetry =
        !is429 &&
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
): Promise<RawExtractionResult> {
  const result = await postJsonWithSingleRetry<RawExtractionResult>(
    "/api/gemini/extract",
    {
      text,
      checklistIds: WEBSITE_CHECKLIST.map((c) => c.id),
    },
    simulateFailure,
  );

  if (!result || !Array.isArray(result.points)) {
    throw new GeminiServiceError("Extraction response missing points array.", "BAD_JSON", false, 502);
  }
  return result;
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
  return result.corrections;
}

export async function extractReplyWithGemini(
  replyText: string,
  simulateFailure = false,
): Promise<RawReplyExtractionResult> {
  const result = await postJsonWithSingleRetry<RawReplyExtractionResult>(
    "/api/gemini/extract-reply",
    {
      replyText,
      checklistIds: WEBSITE_CHECKLIST.map((c) => c.id),
    },
    simulateFailure,
  );

  if (!result || !Array.isArray(result.decisions)) {
    throw new GeminiServiceError("Reply extraction response missing decisions array.", "BAD_JSON", false, 502);
  }
  return result;
}
