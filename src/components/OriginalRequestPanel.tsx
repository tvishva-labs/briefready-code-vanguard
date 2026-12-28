import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, FileText, MessageSquare } from "lucide-react";
import type { Point, ReplyRecord, VagueHighlight } from "../types.ts";

interface OriginalRequestPanelProps {
  originalText: string;
  points: Point[];
  vagueHighlights: VagueHighlight[];
  replies: ReplyRecord[];
  selectedPointId: string | null;
  pulseKey: number;
  onSelectPoint: (pointId: string) => void;
}

interface TextSegment {
  text: string;
  start: number;
  end: number;
  point?: Point;
  isVague?: boolean;
}

function buildSegments(
  sourceText: string,
  points: Point[],
  vagueHighlights: VagueHighlight[],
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

export function OriginalRequestPanel({
  originalText,
  points,
  vagueHighlights,
  replies,
  selectedPointId,
  pulseKey,
  onSelectPoint,
}: OriginalRequestPanelProps) {
  const spanRefs = useRef<Map<string, HTMLElement>>(new Map());
  const [mobileOpen, setMobileOpen] = useState(false);

  const requestPoints = useMemo(
    () => points.filter((p) => p.sourceId === "request"),
    [points],
  );

  const segments = useMemo(
    () => buildSegments(originalText, requestPoints, vagueHighlights),
    [originalText, requestPoints, vagueHighlights],
  );

  useEffect(() => {
    if (!selectedPointId) return;
    setMobileOpen(true);
    const id = window.requestAnimationFrame(() => {
      const el = spanRefs.current.get(selectedPointId);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    });
    return () => window.cancelAnimationFrame(id);
  }, [selectedPointId, pulseKey]);

  const firstOccurrenceRendered = new Set<string>();

  return (
    <aside
      aria-label="Original request with highlighted quotes"
      className="lg:sticky lg:top-24 space-y-4"
    >
      {/* Light paper evidence window matching the signature preview card */}
      <div className="rounded-2xl border border-[#7DD3FC]/40 bg-gradient-to-b from-[#F4F8FF] to-[#E9F0FA] p-5 text-[#0F172A] shadow-[0_20px_50px_-22px_rgba(0,0,0,0.8),0_0_24px_rgba(56,242,207,0.12)]">
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          className="sm:hidden w-full flex items-center justify-between gap-3 text-left"
        >
          <span className="text-base font-semibold text-[#0F172A] flex items-center gap-2">
            <FileText className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
            Original request
          </span>
          <span className="flex items-center gap-2">
            <span className="text-xs font-mono text-[#475569] tabular-nums whitespace-nowrap">
              {originalText.length} chars
            </span>
            <ChevronDown
              className={`h-4 w-4 text-[#475569] transition-transform ${mobileOpen ? "rotate-180" : ""}`}
              aria-hidden="true"
            />
          </span>
        </button>

        <div className="hidden sm:flex items-start justify-between gap-3 mb-3 border-b border-[#CBD5E1]/80 pb-3">
          <div>
            <div className="flex items-center gap-1.5 mb-2" aria-hidden="true">
              <span className="h-2.5 w-2.5 rounded-full bg-[#F87171]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#FBBF24]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#34D399]" />
            </div>
            <h2 className="text-base font-semibold text-[#0F172A] flex items-center gap-2">
              <FileText className="h-4 w-4 text-[#0F766E]" aria-hidden="true" />
              Original request
            </h2>
          </div>
          <span className="text-xs font-mono text-[#475569] tabular-nums whitespace-nowrap pt-1">
            {originalText.length} chars
          </span>
        </div>

        <div className={mobileOpen ? "mt-3 pt-3 border-t border-[#CBD5E1]/80 sm:mt-0 sm:pt-0 sm:border-t-0 block" : "hidden sm:block"}>

        {/* Highlight legend */}
        <div className="mb-3.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-[#334155]">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-3 w-3 rounded-sm bg-[#BBF7D0] border border-[#16A34A]/60"
              aria-hidden="true"
            />
            <CheckCircle2 className="h-3 w-3 text-[#15803D]" aria-hidden="true" />
            Confirmed
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-3 w-3 rounded-sm bg-[#FDE68A] border border-[#D97706]/60"
              aria-hidden="true"
            />
            <AlertTriangle className="h-3 w-3 text-[#B45309]" aria-hidden="true" />
            Unclear
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="vague-underline font-medium text-[#1E293B]">word</span>
            Vague term
          </span>
        </div>

        {/* Unaltered original text */}
        <div className="rounded-xl bg-white border border-[#CBD5E1]/90 p-4 text-sm leading-7 text-[#0F172A] whitespace-pre-wrap break-words font-normal shadow-xs">
          {segments.map((seg, idx) => {
            if (!seg.point) {
              if (seg.isVague) {
                return (
                  <span
                    key={`${seg.start}-${idx}`}
                    className="vague-underline"
                    title="Vague term — needs clarification"
                  >
                    {seg.text}
                  </span>
                );
              }
              return <span key={`${seg.start}-${idx}`}>{seg.text}</span>;
            }

            const pt = seg.point;
            const isSelected = selectedPointId === pt.id;
            const isConfirmed = pt.kind !== "unclear";
            const isFirst = !firstOccurrenceRendered.has(pt.id);
            if (isFirst) firstOccurrenceRendered.add(pt.id);

            return (
              <mark
                key={`${seg.start}-${idx}-${isSelected ? pulseKey : 0}`}
                ref={
                  isFirst
                    ? (el) => {
                        if (el) spanRefs.current.set(pt.id, el);
                        else spanRefs.current.delete(pt.id);
                      }
                    : undefined
                }
                role="button"
                tabIndex={0}
                onClick={() => onSelectPoint(pt.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectPoint(pt.id);
                  }
                }}
                aria-label={`${isConfirmed ? "Confirmed" : "Unclear"} quote: ${seg.text}. Click to inspect item.`}
                className={`cursor-pointer rounded px-1 py-0.5 transition-all text-[#0F172A] ${
                  isConfirmed
                    ? "bg-[#C7F9DF] hover:bg-[#A7F3C9]"
                    : "bg-[#FEF08A] hover:bg-[#FDE047]"
                } ${seg.isVague ? "vague-underline" : ""} ${
                  isSelected ? "ring-2 ring-[#0F766E] animate-quote-pulse" : ""
                }`}
              >
                {seg.text}
              </mark>
            );
          })}
        </div>

        <p className="mt-3 text-[11px] text-[#475569]">
          Click any highlighted passage to jump to its card. The original client message is never altered.
        </p>
        </div>
      </div>

      {/* Client Replies */}
      {replies.map((reply) => {
        const replyPoints = points.filter((p) => p.sourceId === reply.id);
        const replySegments = buildSegments(reply.text, replyPoints, []);
        const replyRendered = new Set<string>();
        return (
          <div
            key={reply.id}
            className="glass-panel rounded-2xl p-5 animate-card-in"
          >
            <h3 className="text-sm font-semibold text-white flex items-center gap-2 mb-3">
              <MessageSquare className="h-4 w-4 text-[#38F2CF]" aria-hidden="true" />
              {reply.label}
            </h3>
            <div className="rounded-xl bg-[#070E20] border border-white/10 p-3.5 text-sm leading-6 text-[#E2ECFF] whitespace-pre-wrap break-words font-light">
              {replySegments.map((seg, idx) => {
                if (!seg.point) return <span key={`${seg.start}-${idx}`}>{seg.text}</span>;
                const pt = seg.point;
                const isSelected = selectedPointId === pt.id;
                const isConfirmed = pt.kind !== "unclear";
                const isFirst = !replyRendered.has(pt.id);
                if (isFirst) replyRendered.add(pt.id);

                return (
                  <mark
                    key={`${seg.start}-${idx}-${isSelected ? pulseKey : 0}`}
                    ref={
                      isFirst
                        ? (el) => {
                            if (el) spanRefs.current.set(pt.id, el);
                            else spanRefs.current.delete(pt.id);
                          }
                        : undefined
                    }
                    role="button"
                    tabIndex={0}
                    onClick={() => onSelectPoint(pt.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onSelectPoint(pt.id);
                      }
                    }}
                    className={`cursor-pointer rounded px-1 py-0.5 text-white ${
                      isConfirmed ? "bg-[#22C55E]/30" : "bg-[#F59E0B]/30"
                    } ${isSelected ? "ring-2 ring-[#38F2CF] animate-quote-pulse" : ""}`}
                  >
                    {seg.text}
                  </mark>
                );
              })}
            </div>
          </div>
        );
      })}
    </aside>
  );
}
