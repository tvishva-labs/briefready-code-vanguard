import { useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, ListChecks, OctagonX, XCircle } from "lucide-react";
import type { AgentStep } from "../types.ts";

interface AgentStepsPanelProps {
  steps: AgentStep[];
  totalElapsedMs: number;
}

export function AgentStepsPanel({ steps, totalElapsedMs }: AgentStepsPanelProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  if (steps.length === 0) return null;

  return (
    <section
      aria-label="Agent execution steps"
      className="glass-panel rounded-2xl p-5 animate-card-in"
    >
      <button
        type="button"
        onClick={() => setMobileOpen((prev) => !prev)}
        aria-expanded={mobileOpen}
        className="sm:hidden w-full flex items-center justify-between gap-2 text-left"
      >
        <div className="min-w-0">
          <span className="section-tag mb-1">Agent Steps</span>
          <h2 className="text-base font-semibold text-white flex items-center gap-2">
            <ListChecks className="h-4 w-4 text-[#38F2CF] shrink-0" aria-hidden="true" />
            <span className="truncate">Orchestrator actions ({steps.length})</span>
          </h2>
        </div>
        <span className="flex items-center gap-2 shrink-0">
          {totalElapsedMs > 0 && (
            <span className="text-xs font-mono text-[#94A8CE] tabular-nums">
              {(totalElapsedMs / 1000).toFixed(2)}s
            </span>
          )}
          <ChevronDown
            className={`h-4 w-4 text-[#94A8CE] transition-transform ${mobileOpen ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
        </span>
      </button>

      <div className="hidden sm:flex flex-wrap items-start justify-between gap-2 mb-3">
        <div>
          <span className="section-tag mb-1.5">Agent Steps</span>
          <h2 className="text-base font-semibold text-white flex items-center gap-2">
            <ListChecks className="h-4 w-4 text-[#38F2CF]" aria-hidden="true" />
            Orchestrator actions &amp; results
          </h2>
        </div>
        {totalElapsedMs > 0 && (
          <span className="text-xs font-mono text-[#94A8CE] tabular-nums">
            Total {(totalElapsedMs / 1000).toFixed(2)}s
          </span>
        )}
      </div>

      <div className={mobileOpen ? "mt-3 pt-2 border-t border-white/10 sm:mt-0 sm:pt-0 sm:border-t-0 block" : "hidden sm:block"}>

      <ol className="divide-y divide-white/10">
        {steps.map((step, index) => {
          const Icon =
            step.status === "ok"
              ? CheckCircle2
              : step.status === "warn"
                ? AlertTriangle
                : step.status === "stopped"
                  ? OctagonX
                  : XCircle;
          const color =
            step.status === "ok"
              ? "text-[#4ADE80]"
              : step.status === "warn"
                ? "text-[#FBBF24]"
                : "text-[#FB7185]";

          return (
            <li
              key={`${step.id}-${step.tool}`}
              className="flex items-start justify-between gap-3 py-2.5 animate-step-in"
              style={{ animationDelay: `${Math.min(index * 45, 280)}ms` }}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded bg-white/10 font-mono text-[11px] font-medium text-[#E2ECFF] tabular-nums">
                  {step.id}
                </span>
                <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${color}`} aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm text-[#EEF3FF] font-normal leading-snug">
                    {step.summary}
                  </p>
                  {step.detail && (
                    <p className="mt-0.5 text-[11px] text-[#94A8CE]">{step.detail}</p>
                  )}
                </div>
              </div>
              <span className="shrink-0 font-mono text-[11px] text-[#94A8CE] tabular-nums pt-0.5">
                {step.elapsedMs}ms
              </span>
            </li>
          );
        })}
      </ol>

      <p className="mt-3 text-[11px] text-[#94A8CE]">
        Shows only allowlisted tool actions and verified outputs. Private model reasoning is never displayed.
      </p>
      </div>
    </section>
  );
}
