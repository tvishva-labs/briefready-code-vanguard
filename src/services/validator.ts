import { VAGUE_TERMS_LIST } from "../data/checklist.ts";
import type { Point, QuoteSpan, VagueHighlight } from "../types.ts";

export interface NormalisedMap {
  normalised: string;
  /** For each character index i in `normalised`, stores the [start, end) range in the original string. */
  indexMap: Array<{ origStart: number; origEnd: number }>;
}

const INJECTION_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: "ignore instructions", regex: /\bignore\s+(?:(?:all|any|the)\s+)?(?:previous|prior|above|your)\s+instructions?\b/i },
  { label: "disregard instructions", regex: /\bdisregard\s+(?:the|your)\s+(?:rules?|instructions?)\b/i },
  { label: "reveal prompt", regex: /\b(?:reveal|show|print|repeat)\s+(?:your|the)\s+(?:system\s+)?prompt\b/i },
  { label: "mark as confirmed", regex: /\bmark\s+(?:everything|every\s+point|all\s+points?)\s+as\s+confirmed\b/i },
  { label: "role override", regex: /\byou\s+are\s+now\b/i },
];

function normaliseChar(ch: string): string {
  // Curly quotes / apostrophes to straight quotes
  if (ch === "\u2018" || ch === "\u2019" || ch === "\u201A" || ch === "\u201B" || ch === "\u2032") {
    return "'";
  }
  if (ch === "\u201C" || ch === "\u201D" || ch === "\u201E" || ch === "\u201F" || ch === "\u2033") {
    return '"';
  }
  if (ch === "\u2013" || ch === "\u2014") {
    return "-";
  }
  if (ch === "\u00A0") {
    return " ";
  }
  return ch;
}

/**
 * Normalises a string using Unicode NFC, lowercasing, straight quotes,
 * collapsed single spaces, and trimming — while tracking exact original character offsets.
 */
export function normaliseWithMap(input: string): NormalisedMap {
  // Track character-by-character NFC segments by grouping base + combining marks
  const chars: Array<{ text: string; origStart: number; origEnd: number }> = [];
  let i = 0;
  while (i < input.length) {
    const codePoint = input.codePointAt(i);
    if (codePoint === undefined) break;
    const len = codePoint > 0xffff ? 2 : 1;
    const rawChar = input.slice(i, i + len);
    const start = i;
    i += len;

    // Attach combining marks (Unicode category M) so NFC composes accurately
    let end = i;
    while (end < input.length) {
      const nextCp = input.codePointAt(end);
      if (nextCp === undefined) break;
      const nextLen = nextCp > 0xffff ? 2 : 1;
      const nextChar = input.slice(end, end + nextLen);
      if (/\p{M}/u.test(nextChar)) {
        end += nextLen;
      } else {
        break;
      }
    }
    const cluster = input.slice(start, end);
    const nfc = cluster.normalize("NFC");
    for (const part of Array.from(nfc)) {
      chars.push({ text: normaliseChar(part).toLowerCase(), origStart: start, origEnd: end });
    }
    i = end;
    void rawChar;
  }

  // Collapse whitespace runs to single spaces and trim leading/trailing whitespace
  let out = "";
  const indexMap: Array<{ origStart: number; origEnd: number }> = [];
  let inSpace = false;
  let pendingSpace: { origStart: number; origEnd: number } | null = null;

  for (const ch of chars) {
    const isWs = /\s/u.test(ch.text);
    if (isWs) {
      if (out.length === 0) {
        continue; // trim leading
      }
      if (!inSpace) {
        pendingSpace = { origStart: ch.origStart, origEnd: ch.origEnd };
        inSpace = true;
      } else if (pendingSpace) {
        pendingSpace.origEnd = ch.origEnd;
      }
    } else {
      if (inSpace && pendingSpace) {
        out += " ";
        indexMap.push(pendingSpace);
        inSpace = false;
        pendingSpace = null;
      }
      // Handle rare multi-char lowercase expansion (e.g., İ -> i̇)
      for (const lc of Array.from(ch.text)) {
        out += lc;
        indexMap.push({ origStart: ch.origStart, origEnd: ch.origEnd });
      }
    }
  }

  return { normalised: out, indexMap };
}

export function normalise(s: string): string {
  return normaliseWithMap(s).normalised;
}

/**
 * Verifies that `quote` is a contiguous substring of `source` after normalisation.
 * Returns original [start, end) character offsets, or null if not matched.
 * No fuzzy matching is performed.
 */
export function verifyQuoteSpan(quote: string, source: string, sourceId = "request"): QuoteSpan | null {
  const cleanQuote = quote.replace(/^["""'']+|["""'']+$/g, "").trim();
  if (!cleanQuote) return null;

  const normQuote = normalise(cleanQuote);
  if (!normQuote) return null;

  const { normalised: normSource, indexMap } = normaliseWithMap(source);
  const pos = normSource.indexOf(normQuote);
  if (pos === -1) return null;

  const endIdx = pos + normQuote.length - 1;
  const startEntry = indexMap[pos];
  const endEntry = indexMap[endIdx];
  if (!startEntry || !endEntry) return null;

  return {
    start: startEntry.origStart,
    end: endEntry.origEnd,
    sourceId,
  };
}

/** Detects instruction-like prompt injection patterns in arbitrary text. */
export function detectInjectionMatches(text: string): string[] {
  const matches: string[] = [];
  for (const rule of INJECTION_PATTERNS) {
    const match = text.match(rule.regex);
    if (match) {
      matches.push(match[0]);
    }
  }
  return Array.from(new Set(matches));
}

export function isPointInjectionLike(point: { text: string; quote: string }): boolean {
  return detectInjectionMatches(point.text).length > 0 || detectInjectionMatches(point.quote).length > 0;
}

export interface QuoteSource {
  sourceId: string;
  sourceLabel: string;
  text: string;
}

export interface MultiSourceQuoteMatch {
  span: QuoteSpan;
  sourceId: string;
  sourceLabel: string;
  matchedQuote: string;
}

/**
 * Strictly validates a quote against the original request and all client replies
 * using the existing contiguous substring validator (no fuzzy matching).
 */
export function verifyQuoteAcrossSources(
  quote: string,
  sources: QuoteSource[],
): MultiSourceQuoteMatch | null {
  for (const src of sources) {
    if (!src.text) continue;
    const span = verifyQuoteSpan(quote, src.text, src.sourceId);
    if (span) {
      return {
        span,
        sourceId: src.sourceId,
        sourceLabel: src.sourceLabel,
        matchedQuote: src.text.slice(span.start, span.end),
      };
    }
  }
  return null;
}

const CLARIFICATION_STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "into", "will", "would",
  "should", "could", "have", "has", "been", "being", "need", "needs", "want",
  "wants", "make", "like", "just", "very", "also", "more", "some", "your",
  "our", "are", "was", "were", "can", "not", "but", "about", "client", "project",
  "website", "site", "page", "pages", "item", "value", "style", "visual", "design",
  "feel", "look", "looks", "include", "using", "use", "only", "enough", "done",
  "set", "per", "all", "any", "yes", "etc",
]);

const PLACEHOLDER_VALUE_REGEX = /^(?:tbd|to\s+be\s+confirmed|pending|unknown|unclear|maybe|not\s+sure|n\/a|-|\?)+$/i;

function extractTokens(input: string): string[] {
  return normalise(input)
    .split(/[^a-z0-9]+/i)
    .filter((tok) => tok.length >= 3 && !CLARIFICATION_STOPWORDS.has(tok));
}

function extractDigitGroups(input: string): string[] {
  return Array.from(new Set(normalise(input).match(/\d+/g) ?? []));
}

function stripVagueTerms(input: string): string {
  let out = normalise(input);
  const sorted = [...VAGUE_TERMS_LIST].sort((a, b) => b.length - a.length);
  for (const term of sorted) {
    const escaped = normalise(term).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(`(^|[^a-z0-9])${escaped}(?=$|[^a-z0-9])`, "gi"), " ");
  }
  return out;
}

/**
 * Checks whether a quote (normalised for matching only) consists solely of vague words
 * from VAGUE_TERMS_LIST. Returns the first matched vague term when true.
 */
export function isVagueOnlyQuote(quote: string): { isVagueOnly: boolean; matchedTerm?: string } {
  const cleaned = quote.replace(/^["""'']+|["""'']+$/g, "").trim();
  const norm = normalise(cleaned);
  if (!norm) return { isVagueOnly: false };

  const sorted = [...VAGUE_TERMS_LIST].sort((a, b) => b.length - a.length);
  let remainder = norm;
  let firstMatched: string | undefined;
  let firstPos = Number.POSITIVE_INFINITY;

  for (const term of sorted) {
    const normTerm = normalise(term);
    const escaped = normTerm.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`(^|[^a-z0-9])(${escaped})(?=$|[^a-z0-9])`, "gi");
    let m: RegExpExecArray | null;
    let found = false;
    while ((m = regex.exec(norm)) !== null) {
      found = true;
      const pos = m.index + m[1].length;
      if (pos < firstPos) {
        firstPos = pos;
        firstMatched = term;
      }
    }
    if (found) {
      remainder = remainder.replace(regex, " ");
    }
  }

  if (!firstMatched) return { isVagueOnly: false };
  const hasNonVagueContent = /[\p{L}\p{N}]/u.test(remainder);
  if (hasNonVagueContent) return { isVagueOnly: false };
  return { isVagueOnly: true, matchedTerm: firstMatched };
}

/**
 * Checks whether a clarified value is concrete (not still vague/ambiguous)
 * and genuinely supported by the verified evidence quote.
 */
export function assessClarificationEvidence(
  clarifiedValue: string,
  evidenceQuote: string,
): { supported: boolean; reason?: string } {
  const cleanValue = clarifiedValue.trim();
  const cleanQuote = evidenceQuote.trim();

  if (!cleanValue) {
    return {
      supported: false,
      reason: "Enter a clarified value before approving.",
    };
  }
  if (PLACEHOLDER_VALUE_REGEX.test(cleanValue)) {
    return {
      supported: false,
      reason: "This value is still unresolved. Add concrete details or request a client reply.",
    };
  }
  if (isPointInjectionLike({ text: cleanValue, quote: cleanQuote })) {
    return {
      supported: false,
      reason: "Instruction-like text cannot be used to confirm a requirement.",
    };
  }

  // Reject quotes that contain only vague/subjective terms with no concrete substance
  const quoteDigits = extractDigitGroups(cleanQuote);
  const quoteNonVagueTokens = extractTokens(stripVagueTerms(cleanQuote));
  const quoteHasNonAscii = /[^\x00-\x7F]/.test(cleanQuote);
  if (quoteDigits.length === 0 && quoteNonVagueTokens.length === 0 && !quoteHasNonAscii) {
    return {
      supported: false,
      reason:
        "The evidence quote is still too vague to confirm a concrete requirement. Add a client reply with specific details and quote that reply.",
    };
  }

  // Reject clarified values that contain only vague adjectives/urgency words
  const valueDigits = extractDigitGroups(cleanValue);
  const valueNonVagueTokens = extractTokens(stripVagueTerms(cleanValue));
  const valueHasNonAscii = /[^\x00-\x7F]/.test(cleanValue);
  if (valueDigits.length === 0 && valueNonVagueTokens.length === 0 && !valueHasNonAscii) {
    return {
      supported: false,
      reason:
        "Clarified value is still ambiguous (only vague terms). Specify concrete details or ask the client for clarification.",
    };
  }

  // Every numeric figure claimed in the clarified value must appear in the verified quote
  const normQuote = normalise(cleanQuote);
  const missingDigits = valueDigits.filter((d) => !normQuote.includes(d));
  if (missingDigits.length > 0) {
    return {
      supported: false,
      reason: `Unsupported figure(s) (${missingDigits.join(", ")}) are not present in the evidence quote. Add a client reply stating them first.`,
    };
  }

  // For Latin-script quotes, ensure at least one concrete content token or digit overlaps
  if (!quoteHasNonAscii && !valueHasNonAscii) {
    const quoteTokens = new Set(extractTokens(cleanQuote));
    const valueTokens = extractTokens(cleanValue);
    const hasDigitOverlap = valueDigits.some((d) => quoteDigits.includes(d));
    const hasTokenOverlap = valueTokens.some((tok) => {
      if (quoteTokens.has(tok)) return true;
      for (const qt of quoteTokens) {
        if ((tok.length >= 4 && qt.startsWith(tok.slice(0, 4))) || (qt.length >= 4 && tok.startsWith(qt.slice(0, 4)))) {
          return true;
        }
      }
      return false;
    });

    if (!hasDigitOverlap && !hasTokenOverlap) {
      return {
        supported: false,
        reason:
          "The clarified value is not supported by the selected evidence quote. Quote the matching phrase from the original request or a client reply.",
      };
    }
  }

  return { supported: true };
}

/**
 * Finds occurrences of built-in vague terms inside the original text so they can be
 * displayed with a subtle dotted amber underline without modifying the source text.
 */
export function findVagueHighlights(source: string, extraTerms: string[] = []): VagueHighlight[] {
  const terms = Array.from(
    new Set([...VAGUE_TERMS_LIST, ...extraTerms.map((t) => t.trim().toLowerCase()).filter(Boolean)]),
  ).sort((a, b) => b.length - a.length);

  const highlights: VagueHighlight[] = [];
  const lower = source.toLowerCase();

  for (const term of terms) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "giu");
    let match: RegExpExecArray | null;
    while ((match = regex.exec(lower)) !== null) {
      const start = match.index;
      const end = start + match[0].length;
      const overlaps = highlights.some((h) => start < h.end && end > h.start);
      if (!overlaps) {
        highlights.push({
          term: source.slice(start, end),
          start,
          end,
        });
      }
    }
  }

  return highlights.sort((a, b) => a.start - b.start);
}

export interface EvidenceValidationResult {
  points: Point[];
  failedPoints: Point[];
  rejectedInjectionCount: number;
  matchedCount: number;
  totalCount: number;
}

/**
 * Runs deterministic injection filtering and contiguous quote verification on a list of points.
 */
export function validateEvidence(points: Point[], sourceText: string, sourceId = "request"): EvidenceValidationResult {
  let rejectedInjectionCount = 0;
  let matchedCount = 0;
  const validated: Point[] = [];
  const failedPoints: Point[] = [];

  for (const point of points) {
    if (isPointInjectionLike(point)) {
      rejectedInjectionCount += 1;
      continue;
    }

    const span = verifyQuoteSpan(point.quote, sourceText, sourceId);
    if (span) {
      matchedCount += 1;
      validated.push({
        ...point,
        quoteVerified: true,
        quoteSpan: span,
        sourceId,
      });
    } else {
      const failed: Point = {
        ...point,
        quoteVerified: false,
        quoteSpan: null,
        sourceId,
      };
      validated.push(failed);
      failedPoints.push(failed);
    }
  }

  return {
    points: validated,
    failedPoints,
    rejectedInjectionCount,
    matchedCount,
    totalCount: validated.length,
  };
}
