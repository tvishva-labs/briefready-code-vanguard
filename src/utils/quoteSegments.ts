import type { Point, VagueHighlight } from "../types.ts";

export interface TextSegment {
  text: string;
  start: number;
  end: number;
  point?: Point;
  isVague?: boolean;
}

export function buildQuoteSegments(
  sourceText: string,
  points: Point[],
  vagueHighlights: VagueHighlight[] = [],
): TextSegment[] {
  const verifiedPoints = points
    .filter((p) => p.quoteVerified && p.quoteSpan && p.reviewStatus !== "rejected")
    .sort((a, b) => (a.quoteSpan?.start ?? 0) - (b.quoteSpan?.start ?? 0));

  const boundaries = new Set<number>([0, sourceText.length]);
  for (const p of verifiedPoints) {
    if (!p.quoteSpan) continue;
    boundaries.add(Math.max(0, Math.min(sourceText.length, p.quoteSpan.start)));
    boundaries.add(Math.max(0, Math.min(sourceText.length, p.quoteSpan.end)));
  }
  for (const vh of vagueHighlights) {
    boundaries.add(Math.max(0, Math.min(sourceText.length, vh.start)));
    boundaries.add(Math.max(0, Math.min(sourceText.length, vh.end)));
  }

  const sorted = Array.from(boundaries).sort((a, b) => a - b);
  const segments: TextSegment[] = [];

  for (let i = 0; i < sorted.length - 1; i++) {
    const start = sorted[i];
    const end = sorted[i + 1];
    if (end <= start) continue;

    const coveringPoints = verifiedPoints.filter(
      (p) => p.quoteSpan && p.quoteSpan.start <= start && p.quoteSpan.end >= end,
    );
    const chosenPoint =
      coveringPoints.find((p) => p.kind === "unclear") ?? coveringPoints[0];

    const isVague = vagueHighlights.some((vh) => vh.start <= start && vh.end >= end);

    segments.push({
      text: sourceText.slice(start, end),
      start,
      end,
      point: chosenPoint,
      isVague,
    });
  }

  return segments;
}
