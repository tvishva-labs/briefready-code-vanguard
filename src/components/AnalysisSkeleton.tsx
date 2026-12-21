export function AnalysisSkeleton() {
  return (
    <div
      aria-live="polite"
      aria-busy="true"
      className="grid grid-cols-1 lg:grid-cols-12 gap-6"
    >
      <span className="sr-only">Analysing client request...</span>
      <div className="lg:col-span-5">
        <div className="glass-panel rounded-2xl p-5 space-y-4">
          <div className="h-4 w-28 rounded bg-white/10" />
          <div className="h-5 w-44 rounded bg-white/15" />
          <div className="space-y-2.5 pt-2">
            <div className="h-3.5 w-full rounded bg-white/8" />
            <div className="h-3.5 w-11/12 rounded bg-white/8" />
            <div className="h-3.5 w-4/5 rounded bg-white/8" />
            <div className="h-3.5 w-full rounded bg-white/8" />
            <div className="h-3.5 w-3/5 rounded bg-white/8" />
          </div>
        </div>
      </div>

      <div className="lg:col-span-7 space-y-4">
        <div className="glass-panel rounded-2xl p-5 flex items-center gap-5">
          <div className="h-20 w-20 rounded-full bg-white/10 shrink-0" />
          <div className="flex-1 space-y-2.5">
            <div className="h-4 w-24 rounded bg-white/10" />
            <div className="h-6 w-48 rounded bg-white/15" />
            <div className="h-3.5 w-3/4 rounded bg-white/8" />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-16 rounded-xl border border-white/10 bg-white/5" />
          ))}
        </div>

        <div className="glass-panel rounded-2xl p-5 space-y-3">
          <div className="h-4 w-32 rounded bg-white/10" />
          <div className="h-16 rounded-xl bg-white/6" />
          <div className="h-16 rounded-xl bg-white/6" />
          <div className="h-16 rounded-xl bg-white/6" />
        </div>
      </div>
    </div>
  );
}
