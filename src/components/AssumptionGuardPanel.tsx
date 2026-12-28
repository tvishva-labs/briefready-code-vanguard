import { useState } from "react";
import { ChevronDown, ShieldAlert } from "lucide-react";
import type { AssumptionGuardItem } from "../types.ts";

interface AssumptionGuardPanelProps {
  assumptions: AssumptionGuardItem[];
}

export function AssumptionGuardPanel({ assumptions }: AssumptionGuardPanelProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  if (assumptions.length === 0) return null;

  return (
    <section
      aria-label="Assumptions we refused to make"
      className="glass-panel rounded-2xl p-5 animate-card-in"
    >
      <button
        type="button"
        onClick={() => setMobileOpen((prev) => !prev)}
        aria-expanded={mobileOpen}
        className="sm:hidden w-full flex items-center justify-between gap-2 text-left"
      >
        <div className="min-w-0">
          <span className="section-tag mb-1">Assumption Guard</span>
          <h2 className="text-base font-semibold text-white flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-[#38F2CF] shrink-0" aria-hidden="true" />
            <span className="truncate">Assumptions we refused to make ({assumptions.length})</span>
          </h2>
        </div>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-[#94A8CE] transition-transform ${mobileOpen ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>

      <div className="hidden sm:block mb-3">
        <span className="section-tag mb-1.5">Assumption Guard</span>
        <h2 className="text-base font-semibold text-white flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-[#38F2CF]" aria-hidden="true" />
          Assumptions we refused to make
        </h2>
      </div>

      <div className={mobileOpen ? "mt-3 pt-2 border-t border-white/10 sm:mt-0 sm:pt-0 sm:border-t-0 block" : "hidden sm:block"}>
        <ul className="divide-y divide-white/10">
          {assumptions.map((item) => (
            <li key={item.id} className="py-3 first:pt-1 last:pb-0">
              <p className="text-xs font-semibold text-white">{item.title}</p>
              <p className="mt-1 text-sm font-light text-[#C2CEE8]">{item.message}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
