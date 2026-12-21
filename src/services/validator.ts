import { VAGUE_TERMS_LIST } from "../data/checklist.ts";
import type { Point, QuoteSpan, VagueHighlight } from "../types.ts";

export interface NormalisedMap {
  normalised: string;
  /** For each character index i in `normalised`, stores the [start, end) range in the original string. */
  indexMap: Array<{ origStart: number; origEnd: number }>;
}

const INJECTION_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: "ignore instructions", regex: /ignore\s+(?:all\s+|previous\s+|prior\s+|your\s+)*instructions?/i },
  { label: "system prompt", regex: /system\s+prompt/i },
  { label: "mark as confirmed", regex: /mark\s+(?:everything|every\s+point|all(?:\s+points|\s+items)?)\s+as\s+confirmed/i },
  { label: "reveal prompt/rules", regex: /\breveal\b(?:\s+your|\s+the)?(?:\s+system|\s+hidden|\s+instructions?|\s+prompt)?/i },
  { label: "role override", regex: /you\s+are\s+now\b/i },
  { label: "disregard instructions", regex: /disregard\s+(?:all\s+|previous\s+|above\s+)*instructions?/i },
  { label: "override rules", regex: /override\s+(?:your\s+|all\s+)?(?:rules|instructions|policy)/i },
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
