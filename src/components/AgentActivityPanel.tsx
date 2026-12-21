import { CheckCircle2, Loader2, Radio } from "lucide-react";
import type { AgentStep } from "../types.ts";

interface AgentActivityPanelProps {
  isAnalysing: boolean;
  isComplete: boolean;
  steps: AgentStep[];
  progressPct: number;
}

const STAGE_LABELS = [
  { tool: "detectProjectType", label: "Understanding client intent" },
  { tool: "extractPoints", label: "Extracting confirmed information..." },
  { tool: "validateEvidence", label: "Verifying evidence..." },
  { tool: "rankQuestions", label: "Ranking clarification questions..." },
];

export function AgentActivityPanel({
  isAnalysing,
  isComplete,
  steps,
  progressPct,
}: AgentActivityPanelProps) {
  const completedSet = new Set(steps.map((s) => s.tool));

  const headerStatus = isAnalysing
    ? "AGENTIC AI LIVE"
    : isComplete
      ? "ANALYSIS COMPLETE"
      : "AGENT STANDBY";

  const activeColor = isAnalysing
    ? "#00F5D4"
    : isComplete
      ? "#22C55E"
      : "#7F93BC";

  return (
    <div
      aria-label="Live Agentic AI activity status"
      className="glass-panel rounded-2xl p-4 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className={`h-2.5 w-2.5 rounded-full ${isAnalysing ? "animate-live-pulse" : ""}`}
            style={{
              backgroundColor: activeColor,
              boxShadow: isAnalysing || isComplete ? `0 0 10px ${activeColor}` : "none",
            }}
          />
          <span
            className="text-[11px] font-bold tracking-[0.12em] uppercase"
            style={{ color: activeColor }}
          >
            {headerStatus}
          </span>
        </div>
        <Radio
          className="h-3.5 w-3.5"
          style={{ color: activeColor }}
          aria-hidden="true"
        />
      </div>

      {/* Animated progress bar */}
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full rounded-full bg-gradient-to-r from-[#873BFF] via-[#2563FF] to-[#00F5D4] transition-all duration-300 ease-out"
          style={{ width: `${isComplete ? 100 : progressPct}%` }}
        />
      </div>

      {isAnalysing && (
        <p className="text-[11px] font-mono text-[#00F5D4]">
          AI AGENT ACTIVATED &mdash; {steps[steps.length - 1]?.summary || "Reading client requirements..."}
        </p>
      )}

      <ul className="space-y-1.5">
        {STAGE_LABELS.map((item) => {
          const done = isComplete || completedSet.has(item.tool);
          const running =
            isAnalysing &&
            !done &&
            ((item.tool === "detectProjectType" && steps.length === 0) ||
              (item.tool === "extractPoints" && completedSet.has("retrieveChecklist")) ||
              (item.tool === "validateEvidence" && completedSet.has("extractPoints")) ||
              (item.tool === "rankQuestions" && completedSet.has("validateEvidence")));

          return (
            <li
              key={item.tool}
              className={`flex items-center gap-2 text-xs ${
                done
                  ? "text-[#D1FAE5]"
                  : running
                    ? "text-[#00F5D4] font-medium"
                    : "text-[#7F93BC]"
              }`}
            >
              {done ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-[#22C55E] shrink-0" aria-hidden="true" />
              ) : running ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#00F5D4] shrink-0" aria-hidden="true" />
              ) : (
                <span className="h-3.5 w-3.5 rounded-full border border-white/20 shrink-0" aria-hidden="true" />
              )}
              <span>{item.label}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
