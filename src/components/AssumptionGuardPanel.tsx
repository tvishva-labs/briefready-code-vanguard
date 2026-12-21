import { ShieldAlert } from "lucide-react";
import type { AssumptionGuardItem } from "../types.ts";

interface AssumptionGuardPanelProps {
  assumptions: AssumptionGuardItem[];
}

export function AssumptionGuardPanel({ assumptions }: AssumptionGuardPanelProps) {
  if (assumptions.length === 0) return null;

  return (
    <section
      aria-label="Assumptions we refused to make"
      className="glass-panel rounded-2xl p-5 animate-card-in"
    >
      <div className="mb-3">
        <span className="section-tag mb-1.5">Assumption Guard</span>
        <h2 className="text-base font-semibold text-white flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-[#38F2CF]" aria-hidden="true" />
          Assumptions we refused to make
        </h2>
      </div>

      <ul className="divide-y divide-white/10">
        {assumptions.map((item) => (
          <li key={item.id} className="py-3 first:pt-1 last:pb-0">
            <p className="text-xs font-semibold text-white">{item.title}</p>
            <p className="mt-1 text-sm font-light text-[#C2CEE8]">{item.message}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
