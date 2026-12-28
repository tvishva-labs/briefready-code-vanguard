import { Clock } from "lucide-react";
import { getChecklistLabel } from "../data/checklist.ts";
import type { ProjectCategory, ProjectHistoryEvent } from "../types.ts";

interface DecisionHistoryPanelProps {
  events: ProjectHistoryEvent[];
  category?: ProjectCategory;
}

const EVENT_LABELS: Record<string, string> = {
  requirement_confirmed: "Requirement confirmed",
  requirement_edited: "Requirement edited",
  requirement_rejected: "Requirement rejected",
  client_reply_received: "Client reply received",
  conflict_detected: "Conflict detected",
  conflict_resolved: "Conflict resolved",
  decision_changed: "Decision changed",
  category_changed: "Category changed",
  project_saved: "Project saved",
  project_imported: "Project imported",
};

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function DecisionHistoryPanel({ events, category = "website" }: DecisionHistoryPanelProps) {
  if (events.length === 0) return null;

  return (
    <section
      aria-label="Decision history timeline"
      className="glass-panel rounded-2xl p-5 space-y-4 animate-card-in"
    >
      <div>
        <span className="section-tag mb-1.5">Audit Trail</span>
        <h2 className="text-base font-semibold text-white flex items-center gap-2">
          <Clock className="h-4 w-4 text-[#38F2CF]" aria-hidden="true" />
          Decision history
          <span className="text-xs font-normal text-[#94A8CE] tabular-nums">
            ({events.length})
          </span>
        </h2>
        <p className="text-xs text-[#94A8CE] mt-0.5">
          Append-only record of confirmations, replies, conflicts, and reviewer decisions.
        </p>
      </div>

      <ol className="relative border-l border-white/15 pl-4 space-y-3 ml-1">
        {events.map((ev, idx) => (
          <li key={ev.id ?? `ev-${idx}`} className="relative text-xs space-y-0.5">
            <span
              aria-hidden="true"
              className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-[#00F5D4] shadow-[0_0_8px_rgba(0,245,212,0.65)]"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-white">
                {EVENT_LABELS[ev.eventType] ?? ev.eventType}
                {ev.decisionId ? (
                  <span className="ml-1.5 text-[11px] font-medium text-[#38F2CF]">
                    {getChecklistLabel(ev.decisionId, category)}
                  </span>
                ) : null}
              </span>
              <span className="text-[11px] text-[#94A8CE] tabular-nums">
                {formatTime(ev.createdAt)}
              </span>
            </div>
            {(ev.oldValue || ev.newValue) && (
              <p className="text-[#C2CEE8]">
                {ev.oldValue ? <span className="text-[#94A8CE]">{ev.oldValue}</span> : null}
                {ev.oldValue && ev.newValue ? " → " : null}
                {ev.newValue ? <span className="text-white">{ev.newValue}</span> : null}
              </p>
            )}
            {ev.sourceQuote && (
              <p className="text-[11px] text-[#94A8CE] italic">
                &ldquo;{ev.sourceQuote}&rdquo;
                {ev.sourceLabel ? ` · ${ev.sourceLabel}` : ""}
              </p>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
