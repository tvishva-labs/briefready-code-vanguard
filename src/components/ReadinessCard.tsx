import { useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  FileSearch,
  Info,
  ShieldCheck,
} from "lucide-react";
import { isUnclearPointResolved } from "../services/orchestrator.ts";
import type { AgentState } from "../types.ts";

interface ReadinessCardProps {
  state: AgentState;
}

export function ReadinessCard({ state }: ReadinessCardProps) {
  const { readiness, points, decisions, verification } = state;
  const [displayScore, setDisplayScore] = useState(0);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) {
      setDisplayScore(readiness.score);
      return;
    }

    setDisplayScore(0);
    const frame = requestAnimationFrame(() => {
      setDisplayScore(readiness.score);
    });
    return () => cancelAnimationFrame(frame);
  }, [readiness.score]);

  const confirmedReqCount = points.filter(
    (p) => p.kind === "requirement" && p.quoteVerified && p.reviewStatus !== "rejected",
  ).length;
  const confirmedCtxCount = points.filter(
    (p) => p.kind === "context_fact" && p.quoteVerified && p.reviewStatus !== "rejected",
  ).length;
  const unclearCount = points.filter(
    (p) =>
      p.kind === "unclear" &&
      p.reviewStatus !== "rejected" &&
      !isUnclearPointResolved(p, decisions).resolved,
  ).length;
  const missingCount = decisions.filter((d) => d.state === "missing").length;
  const openConflictsCount = (state.issues ?? []).filter(
    (i) => i.status === "open" && i.type === "contradiction",
  ).length;

  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (displayScore / 100) * circumference;

  const ringColor =
    readiness.verdict === "Not ready: clarify first"
      ? "#F43F5E"
      : readiness.verdict !== "Ready to start"
        ? "#FBBF24"
        : "#38F2CF";

  const verdictStyle =
    readiness.verdict === "Not ready: clarify first"
      ? "bg-[#F43F5E]/15 text-[#FDA4AF] border border-[#F43F5E]/40"
      : readiness.verdict !== "Ready to start"
        ? "bg-[#FBBF24]/15 text-[#FDE68A] border border-[#FBBF24]/40"
        : "bg-[#22C55E]/15 text-[#86EFAC] border border-[#22C55E]/40";

  const VerdictIcon =
    readiness.verdict === "Not ready: clarify first"
      ? AlertCircle
      : readiness.verdict !== "Ready to start"
        ? AlertTriangle
        : CheckCircle2;

  return (
    <section
      aria-label="Brief readiness score and summary"
      className="space-y-4 animate-card-in"
    >
      <div className="glass-panel rounded-2xl p-5">
        <div className="flex flex-col sm:flex-row sm:items-center gap-5">
          {/* Score ring */}
          <div className="relative flex h-24 w-24 shrink-0 items-center justify-center">
            <svg
              className="h-24 w-24 -rotate-90 drop-shadow-[0_0_10px_rgba(56,242,207,0.22)]"
              viewBox="0 0 96 96"
              aria-hidden="true"
            >
              <circle
                cx="48"
                cy="48"
                r={radius}
                fill="none"
                stroke="rgba(255,255,255,0.1)"
                strokeWidth="7"
              />
              <circle
                cx="48"
                cy="48"
                r={radius}
                fill="none"
                stroke={ringColor}
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                style={{ transition: "stroke-dashoffset 550ms ease-out" }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-2xl font-bold text-white tabular-nums leading-none">
                {readiness.score}
              </span>
              <span className="text-[10px] text-[#94A8CE] mt-0.5 tabular-nums">/ 100</span>
            </div>
          </div>

          <div className="min-w-0 flex-1 space-y-2.5">
            <span className="section-tag">Readiness Score</span>
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${verdictStyle}`}
              >
                <VerdictIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {readiness.verdict}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold tabular-nums ${
                  openConflictsCount > 0
                    ? "border-[#F43F5E]/45 bg-[#F43F5E]/15 text-[#FDA4AF]"
                    : "border-[#22C55E]/35 bg-[#22C55E]/10 text-[#86EFAC]"
                }`}
              >
                {openConflictsCount} {openConflictsCount === 1 ? "open conflict" : "open conflicts"}
              </span>
              <span className="text-xs text-[#94A8CE] tabular-nums">
                {readiness.resolvedWeight} of {readiness.totalWeight} checklist points covered
              </span>
            </div>
            <p className="text-sm text-[#D6E0F5] font-light">
              {readiness.reasons.join(" · ")}
            </p>
            <p className="text-[11px] text-[#94A8CE] leading-snug">
              Unclear items earn half credit, so the score can be above 0 even when nothing is confirmed yet.
            </p>
          </div>
        </div>
      </div>

      {/* Status summary chips */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-2.5">
        <div className="rounded-xl border border-[#22C55E]/30 bg-[#22C55E]/10 px-3.5 py-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#86EFAC]">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Confirmed reqs</span>
          </div>
          <div className="mt-1 text-xl font-bold text-white tabular-nums">
            {confirmedReqCount}
          </div>
        </div>

        <div className="rounded-xl border border-[#22C55E]/25 bg-[#22C55E]/8 px-3.5 py-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#86EFAC]">
            <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Context facts</span>
          </div>
          <div className="mt-1 text-xl font-bold text-white tabular-nums">
            {confirmedCtxCount}
          </div>
        </div>

        <div className="rounded-xl border border-[#FBBF24]/30 bg-[#FBBF24]/10 px-3.5 py-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#FDE68A]">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Unclear</span>
          </div>
          <div className="mt-1 text-xl font-bold text-white tabular-nums">
            {unclearCount}
          </div>
        </div>

        <div className="rounded-xl border border-[#F43F5E]/30 bg-[#F43F5E]/10 px-3.5 py-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#FDA4AF]">
            <FileSearch className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Missing</span>
          </div>
          <div className="mt-1 text-xl font-bold text-white tabular-nums">
            {missingCount}
          </div>
        </div>

        <div className="col-span-2 sm:col-span-1 rounded-xl border border-[#38F2CF]/35 bg-[#14B8A6]/12 px-3.5 py-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#5EFCE0]">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Quotes verified</span>
          </div>
          <div className="mt-1 text-xl font-bold text-white tabular-nums">
            {verification.matchedSpans} of {verification.totalSpans}
          </div>
        </div>
      </div>
    </section>
  );
}
