import {
  AlertTriangle,
  Check,
  FileEdit,
  HelpCircle,
  MessageSquareText,
  ScanSearch,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { AgentStep } from "../types.ts";

interface AgentWorkflowProps {
  steps: AgentStep[];
  isAnalysing: boolean;
  isComplete: boolean;
  compact?: boolean;
}

const WORKFLOW_STAGES = [
  { key: "input", label: "Client Message", toolMatch: ["detectProjectType"], icon: MessageSquareText },
  { key: "understand", label: "AI Understanding", toolMatch: ["retrieveChecklist"], icon: Sparkles },
  { key: "extract", label: "Requirement Extraction", toolMatch: ["extractPoints"], icon: ScanSearch },
  { key: "verify", label: "Evidence Verification", toolMatch: ["validateEvidence", "correctQuotes"], icon: ShieldCheck },
  { key: "uncertain", label: "Uncertainty Detection", toolMatch: ["injectionGuard", "fallbackMode"], icon: AlertTriangle },
  { key: "rank", label: "Question Prioritisation", toolMatch: ["rankQuestions"], icon: HelpCircle },
  { key: "brief", label: "Editable Project Brief", toolMatch: ["generateBrief", "updateFromReply"], icon: FileEdit },
];

export function AgentWorkflow({
  steps,
  isAnalysing,
  isComplete,
  compact = false,
}: AgentWorkflowProps) {
  const completedTools = new Set(steps.map((s) => s.tool));

  const getStageState = (idx: number): "done" | "active" | "idle" => {
    if (isComplete) return "done";
    const stage = WORKFLOW_STAGES[idx];
    const hasRun = stage.toolMatch.some((t) => completedTools.has(t));
    if (hasRun) return "done";

    if (isAnalysing) {
      // Find first stage not yet completed and mark it active
      const firstIncompleteIdx = WORKFLOW_STAGES.findIndex(
        (st) => !st.toolMatch.some((t) => completedTools.has(t)),
      );
      if (idx === firstIncompleteIdx) return "active";
    }
    return "idle";
  };

  return (
    <section
      aria-label="Agentic AI workflow pipeline"
      className={`glass-panel rounded-2xl ${compact ? "p-4" : "p-5"}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2.5">
          <span className="section-tag">Agentic Workflow</span>
          <span className="text-xs text-[#C2CEE8]">
            {isAnalysing
              ? "Pipeline actively running..."
              : isComplete
                ? "All 7 stages completed"
                : "Plan · Act · Observe · Validate · Decide · Update"}
          </span>
        </div>
        <span className="text-[11px] font-mono text-[#7F93BC] tabular-nums">
          {WORKFLOW_STAGES.filter((_, i) => getStageState(i) === "done").length} / 7 stages
        </span>
      </div>

      {/* Horizontal scrollable connected nodes on desktop, wrapped cleanly on mobile */}
      <div className="flex flex-col md:flex-row md:items-center gap-2 md:gap-0 overflow-x-auto pb-1">
        {WORKFLOW_STAGES.map((stage, idx) => {
          const state = getStageState(idx);
          const Icon = stage.icon;
          const isLast = idx === WORKFLOW_STAGES.length - 1;

          return (
            <div key={stage.key} className="flex md:flex-1 items-center min-w-0">
              <div
                className={`relative flex items-center gap-2.5 md:flex-col md:justify-center md:text-center rounded-xl border px-3 py-2.5 w-full md:min-w-[106px] transition-all duration-300 ${
                  state === "done"
                    ? "border-[#22C55E]/55 bg-[#092924]/75 shadow-[0_0_16px_rgba(34,197,94,0.18)]"
                    : state === "active"
                      ? "border-[#00F5D4] bg-[#0B2D38]/90 shadow-[0_0_24px_rgba(0,245,212,0.38)]"
                      : "border-white/12 bg-[#071024]/75"
                }`}
              >
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
                    state === "done"
                      ? "border-[#4ADE80]/60 bg-[#22C55E]/20 text-[#4ADE80]"
                      : state === "active"
                        ? "border-[#00F5D4] bg-[#00F5D4]/20 text-[#00F5D4]"
                        : "border-white/15 bg-white/5 text-[#7F93BC]"
                  }`}
                >
                  {state === "done" ? (
                    <Check className="h-4 w-4 stroke-[2.6]" aria-hidden="true" />
                  ) : (
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </span>
                <span
                  className={`text-[11px] font-medium leading-tight ${
                    state === "done"
                      ? "text-[#D1FAE5]"
                      : state === "active"
                        ? "text-[#00F5D4]"
                        : "text-[#94A8CE]"
                  }`}
                >
                  {stage.label}
                </span>
              </div>

              {/* Animated neon connector line */}
              {!isLast && (
                <div
                  aria-hidden="true"
                  className="hidden md:block relative h-[2px] w-5 shrink-0 overflow-hidden bg-white/12"
                >
                  <div
                    className={`h-full w-full ${
                      state === "done"
                        ? "bg-gradient-to-r from-[#22C55E] to-[#00F5D4]"
                        : state === "active"
                          ? "bg-[#00F5D4]/50"
                          : "bg-transparent"
                    }`}
                  />
                  {(isAnalysing || isComplete) && (
                    <span
                      className="animate-flow-particle absolute top-0 left-0 h-full w-2.5 rounded-full bg-[#00F5D4] shadow-[0_0_8px_#00F5D4]"
                      style={{ animationDelay: `${idx * 0.22}s` }}
                    />
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
