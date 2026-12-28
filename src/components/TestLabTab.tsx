import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock,
  FlaskConical,
  Loader2,
  Lock,
  Play,
  ShieldCheck,
  Square,
  XCircle,
} from "lucide-react";
import { getChecklistLabel } from "../data/checklist.ts";
import { SAMPLE_REQUESTS } from "../data/samples.ts";
import { runAnalysis, runAnalysisFromSavedExtraction } from "../services/orchestrator.ts";
import { runSelfChecks } from "../services/selfChecks.ts";
import type { SelfCheckResult, TestLabRowResult } from "../types.ts";

interface TestLabTabProps {
  simulateFailure: boolean;
  onToggleSimulateFailure?: (value: boolean) => void;
  isGuest?: boolean;
  onRequireSignIn?: () => void;
}

const LIVE_PAUSE_SECONDS = 12;

export function TestLabTab({
  simulateFailure,
  onToggleSimulateFailure,
  isGuest = false,
  onRequireSignIn,
}: TestLabTabProps) {
  const [rows, setRows] = useState<TestLabRowResult[]>(() =>
    SAMPLE_REQUESTS.map((s) => ({
      sampleId: s.id,
      sampleName: s.name,
      status: "pending",
      elapsedMs: 0,
      confirmedCount: 0,
      quotesMatched: 0,
      quotesTotal: 0,
      quotesVerifiedPct: 0,
      accuracyMatched: 0,
      accuracyTotal: s.expected.length,
      accuracyPct: 0,
      fallbackMode: false,
      injectionBlocked: false,
      failures: [],
    })),
  );
  const [mode, setMode] = useState<"saved" | "live">("saved");
  const [isRunning, setIsRunning] = useState(false);
  const [pauseRemaining, setPauseRemaining] = useState(0);
  const [rateLimitNotice, setRateLimitNotice] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [selfChecks, setSelfChecks] = useState<SelfCheckResult[] | null>(null);

  const stopRequestedRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      stopRequestedRef.current = true;
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
    };
  }, []);

  const waitWithCountdown = (seconds: number, onTick?: (left: number) => void): Promise<boolean> => {
    const total = Math.max(1, Math.ceil(seconds));
    const endsAt = Date.now() + total * 1000;
    onTick?.(total);
    return new Promise((resolve) => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      timerRef.current = window.setInterval(() => {
        if (stopRequestedRef.current) {
          if (timerRef.current !== null) {
            window.clearInterval(timerRef.current);
            timerRef.current = null;
          }
          onTick?.(0);
          resolve(false);
          return;
        }
        const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
        onTick?.(left);
        if (left <= 0) {
          if (timerRef.current !== null) {
            window.clearInterval(timerRef.current);
            timerRef.current = null;
          }
          resolve(true);
        }
      }, 250);
    });
  };

  const handleStop = () => {
    stopRequestedRef.current = true;
    setPauseRemaining(0);
    setRateLimitNotice(null);
  };

  const handleRun = async (runMode: "saved" | "live") => {
    if (isRunning) return;
    if (runMode === "live" && isGuest) {
      onRequireSignIn?.();
      return;
    }
    stopRequestedRef.current = false;
    setIsRunning(true);
    setPauseRemaining(0);
    setRateLimitNotice(null);
    setProgress(0);

    const updated = SAMPLE_REQUESTS.map((s) => ({
      sampleId: s.id,
      sampleName: s.name,
      status: "pending" as const,
      elapsedMs: 0,
      confirmedCount: 0,
      quotesMatched: 0,
      quotesTotal: 0,
      quotesVerifiedPct: 0,
      accuracyMatched: 0,
      accuracyTotal: s.expected.length,
      accuracyPct: 0,
      fallbackMode: false,
      injectionBlocked: false,
      failures: [] as string[],
    }));
    setRows([...updated]);

    for (let i = 0; i < SAMPLE_REQUESTS.length; i++) {
      if (stopRequestedRef.current) {
        setRows((prev) =>
          prev.map((r, idx) => (idx >= i && r.status === "pending" ? { ...r, status: "stopped" } : r)),
        );
        break;
      }

      const sample = SAMPLE_REQUESTS[i];

      // In saved mode, run only presets with saved live extractions (0 AI calls)
      if (runMode === "saved" && !sample.savedExtraction) {
        setRows((prev) =>
          prev.map((r, idx) =>
            idx === i
              ? {
                  ...r,
                  status: "skipped",
                  failures: ["No saved result yet — choose Run live to evaluate."],
                }
              : r,
          ),
        );
        setProgress(Math.round(((i + 1) / SAMPLE_REQUESTS.length) * 100));
        continue;
      }

      setRows((prev) =>
        prev.map((r, idx) => (idx === i ? { ...r, status: "running" } : r)),
      );

      let madeLiveAttempt = false;
      try {
        let result;
        if (runMode === "saved" && sample.savedExtraction) {
          result = await runAnalysisFromSavedExtraction(
            sample.text,
            sample.savedExtraction,
            {},
            sample.projectCategory,
            sample.savedConflicts,
          );
        } else {
          madeLiveAttempt = true;
          result = await runAnalysis(
            sample.text,
            { simulateFailure, category: sample.projectCategory },
            {
              onRateLimitWait: async (seconds, message) => {
                setRateLimitNotice(`Rate limit (429): ${message}`);
                await waitWithCountdown(seconds, (left) => {
                  setPauseRemaining(left);
                });
                setRateLimitNotice(null);
              },
            },
          );
        }

        const confirmedPoints = result.points.filter(
          (p) => (p.kind === "requirement" || p.kind === "context_fact") && p.quoteVerified,
        );
        const qTotal = result.verification.totalSpans;
        const qMatched = result.verification.matchedSpans;
        const qPct = qTotal > 0 ? Math.round((100 * qMatched) / qTotal) : 100;

        let accMatched = 0;
        const failures: string[] = [];
        for (const exp of sample.expected) {
          const actual = result.decisions.find((d) => d.checklistId === exp.checklistId);
          if (actual && actual.state === exp.expectedState) {
            accMatched += 1;
          } else {
            failures.push(
              `${getChecklistLabel(exp.checklistId, result.category)}: expected ${exp.expectedState}, got ${actual?.state ?? "none"}`,
            );
          }
        }
        const accPct =
          sample.expected.length > 0
            ? Math.round((100 * accMatched) / sample.expected.length)
            : 100;

        setRows((prev) =>
          prev.map((r, idx) =>
            idx === i
              ? {
                  ...r,
                  status: "done",
                  dataSource: result.dataSource,
                  elapsedMs: result.totalElapsedMs,
                  confirmedCount: confirmedPoints.length,
                  quotesMatched: qMatched,
                  quotesTotal: qTotal,
                  quotesVerifiedPct: qPct,
                  accuracyMatched: accMatched,
                  accuracyTotal: sample.expected.length,
                  accuracyPct: accPct,
                  fallbackMode: result.fallbackMode,
                  injectionBlocked: result.injectionDetected,
                  failures,
                }
              : r,
          ),
        );
      } catch (err) {
        setRows((prev) =>
          prev.map((r, idx) =>
            idx === i
              ? {
                  ...r,
                  status: "error",
                  errorMessage: err instanceof Error ? err.message : "Run failed",
                  failures: [err instanceof Error ? err.message : "Run failed"],
                }
              : r,
          ),
        );
      }

      setProgress(Math.round(((i + 1) / SAMPLE_REQUESTS.length) * 100));

      if (stopRequestedRef.current) {
        setRows((prev) =>
          prev.map((r, idx) => (idx > i && r.status === "pending" ? { ...r, status: "stopped" } : r)),
        );
        break;
      }

      if (runMode === "live" && madeLiveAttempt && i < SAMPLE_REQUESTS.length - 1 && !simulateFailure) {
        const cont = await waitWithCountdown(LIVE_PAUSE_SECONDS, (left) => {
          setPauseRemaining(left);
        });
        if (!cont) {
          setRows((prev) =>
            prev.map((r, idx) => (idx > i && r.status === "pending" ? { ...r, status: "stopped" } : r)),
          );
          break;
        }
      }
    }

    setPauseRemaining(0);
    setRateLimitNotice(null);
    setIsRunning(false);
  };

  const handleRunSelfChecks = () => {
    setSelfChecks(runSelfChecks());
  };

  const completedRows = rows.filter((r) => r.status === "done");
  const hasSavedRows = completedRows.some((r) => r.dataSource === "saved");
  const totalQuotes = completedRows.reduce((s, r) => s + r.quotesTotal, 0);
  const matchedQuotes = completedRows.reduce((s, r) => s + r.quotesMatched, 0);
  const validatorPassPct =
    completedRows.length === 0
      ? null
      : totalQuotes > 0
        ? Math.round((100 * matchedQuotes) / totalQuotes)
        : 100;

  const totalAccItems = completedRows.reduce((s, r) => s + r.accuracyTotal, 0);
  const matchedAccItems = completedRows.reduce((s, r) => s + r.accuracyMatched, 0);
  const decisionAccuracyPct =
    completedRows.length === 0 || totalAccItems === 0
      ? null
      : Math.round((100 * matchedAccItems) / totalAccItems);

  const avgTimeMs =
    completedRows.length === 0
      ? null
      : Math.round(completedRows.reduce((s, r) => s + r.elapsedMs, 0) / completedRows.length);

  return (
    <div className="space-y-6 animate-card-in">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <span className="section-tag mb-2">Evaluation Suite</span>
          <h1 className="text-2xl sm:text-3xl font-bold text-white flex items-center gap-2.5">
            <FlaskConical className="h-6 w-6 text-[#38F2CF]" aria-hidden="true" />
            Test Lab
          </h1>
          <p className="mt-1 text-sm font-light text-[#B8C4E0]">
            Defaults to saved results for 7 built-in samples across Website, Mobile App, and E-commerce (0 AI calls). Choose &ldquo;Run live&rdquo; to evaluate all 12 presets sequentially with a 12s pause.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="group"
            aria-label="Test Lab run mode"
            className="inline-flex rounded-full border border-white/15 bg-[#070E20] p-0.5 text-xs"
          >
            <button
              type="button"
              disabled={isRunning}
              onClick={() => setMode("saved")}
              className={`rounded-full px-3 py-1.5 font-medium cursor-pointer transition-colors disabled:opacity-50 ${
                mode === "saved" ? "bg-[#14B8A6]/25 text-[#5EFCE0]" : "text-[#94A8CE] hover:text-white"
              }`}
            >
              Saved (0 AI calls)
            </button>
            <button
              type="button"
              disabled={isRunning}
              onClick={() => {
                if (isGuest) {
                  onRequireSignIn?.();
                  return;
                }
                setMode("live");
              }}
              title={isGuest ? "Sign in required for Test Lab live runs" : undefined}
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 font-medium cursor-pointer transition-colors disabled:opacity-50 ${
                mode === "live" && !isGuest
                  ? "bg-[#14B8A6]/25 text-[#5EFCE0]"
                  : "text-[#94A8CE] hover:text-white"
              }`}
            >
              {isGuest && <Lock className="h-3 w-3 text-[#FBBF24]" aria-hidden="true" />}
              Run live
            </button>
          </div>

          <button
            type="button"
            onClick={handleRunSelfChecks}
            className="cta-ghost inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium cursor-pointer"
          >
            <ShieldCheck className="h-4 w-4 text-[#38F2CF]" aria-hidden="true" />
            Run self-checks
          </button>

          {isRunning ? (
            <button
              type="button"
              onClick={handleStop}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#F43F5E]/60 bg-[#F43F5E]/20 px-5 py-2 text-xs font-semibold text-[#FECDD3] hover:bg-[#F43F5E]/30 cursor-pointer"
            >
              <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              Stop
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleRun(mode)}
              className="cta-mint inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-xs cursor-pointer"
            >
              {mode === "saved" ? (
                <>
                  <Archive className="h-4 w-4" aria-hidden="true" />
                  Run saved
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  Run live
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {onToggleSimulateFailure && (
        <div className="glass-panel rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2.5 text-xs sm:text-sm text-[#E2ECFF] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={simulateFailure}
              onChange={(e) => onToggleSimulateFailure(e.target.checked)}
              className="h-4 w-4 rounded border-white/25 bg-[#070E20] accent-[#F43F5E]"
            />
            <span>Simulate API failure (demo fallback)</span>
          </label>
          <span className="text-[11px] text-[#94A8CE]">
            When ON, analyses skip live AI calls and run limited rule-based mode without using free analyses.
          </span>
        </div>
      )}

      {hasSavedRows && (
        <div
          role="status"
          className="rounded-xl border border-[#00F5D4]/45 bg-[#00F5D4]/10 px-4 py-3 flex items-center gap-2.5 text-sm text-[#CCFBF1]"
        >
          <Archive className="h-4 w-4 text-[#00F5D4] shrink-0" aria-hidden="true" />
          <span className="font-medium">
            Saved result from an earlier live run, not generated now.
          </span>
        </div>
      )}

      {rateLimitNotice && (
        <div
          role="alert"
          className="rounded-xl border border-[#F43F5E]/60 bg-[#F43F5E]/15 px-4 py-3 flex items-center gap-2.5 text-xs sm:text-sm text-[#FECDD3]"
        >
          <Clock className="h-4 w-4 text-[#FB7185] shrink-0" aria-hidden="true" />
          <span>
            {rateLimitNotice}
            {pauseRemaining > 0 ? ` Waiting ${pauseRemaining}s before falling back...` : ""}
          </span>
        </div>
      )}

      {/* Summary metric cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="glass-panel rounded-2xl p-4">
          <p className="text-xs text-[#94A8CE]">Confirmed items passing validator</p>
          <p className="mt-1 text-2xl font-bold text-[#38F2CF] tabular-nums">
            {validatorPassPct === null ? "—" : `${validatorPassPct}%`}
          </p>
          <p className="mt-0.5 text-[11px] text-[#94A8CE]">Target: 100% exact verbatim match</p>
        </div>

        <div className="glass-panel rounded-2xl p-4">
          <p className="text-xs text-[#94A8CE]">Decision accuracy</p>
          <p className="mt-1 text-2xl font-bold text-white tabular-nums">
            {decisionAccuracyPct === null ? "—" : `${decisionAccuracyPct}%`}
          </p>
          <p className="mt-0.5 text-[11px] text-[#94A8CE] tabular-nums">
            {completedRows.length > 0
              ? `${matchedAccItems} of ${totalAccItems} expected checklist checks`
              : "Run suite to measure"}
          </p>
        </div>

        <div className="glass-panel rounded-2xl p-4">
          <p className="text-xs text-[#94A8CE]">Average time</p>
          <p className="mt-1 text-2xl font-bold text-white tabular-nums">
            {avgTimeMs === null ? "—" : `${(avgTimeMs / 1000).toFixed(2)}s`}
          </p>
          <p className="mt-0.5 text-[11px] text-[#94A8CE]">End-to-end per request</p>
        </div>
      </div>

      {(isRunning || progress > 0) && (
        <div className="space-y-1.5">
          <div className="flex justify-between text-xs text-[#C2CEE8] tabular-nums">
            <span>
              {isRunning
                ? pauseRemaining > 0 && !rateLimitNotice
                  ? `Quota pause before next preset: ${pauseRemaining}s`
                  : "Evaluating preset requests..."
                : stopRequestedRef.current
                  ? "Suite stopped"
                  : "Suite completed"}
            </span>
            <span>{progress}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full bg-gradient-to-r from-[#8B5CF6] via-[#38BDF8] to-[#38F2CF] transition-all duration-300 ease-out"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}

      {/* Results table */}
      <div className="glass-panel overflow-x-auto rounded-2xl">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-white/10 bg-[#070E20]/70 text-[#CBD5E1]">
            <tr>
              <th className="px-4 py-3 font-semibold whitespace-nowrap">Request</th>
              <th className="px-3 py-3 font-semibold whitespace-nowrap">Status</th>
              <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">Time</th>
              <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">Confirmed</th>
              <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">Quotes verified</th>
              <th className="px-3 py-3 font-semibold text-right whitespace-nowrap">Decision accuracy</th>
              <th className="px-4 py-3 font-semibold">Notes / failures</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/8">
            {rows.map((row, idx) => {
              const sample = SAMPLE_REQUESTS[idx];
              return (
                <tr key={row.sampleId} className="hover:bg-white/[0.03]">
                  <td className="px-4 py-3 align-top">
                    <div className="font-medium text-white">{row.sampleName}</div>
                    <div
                      className="mt-0.5 text-[11px] text-[#94A8CE] max-w-xs truncate"
                      title={sample.text}
                    >
                      {sample.category} &middot; {sample.text}
                    </div>
                  </td>
                  <td className="px-3 py-3 align-top whitespace-nowrap">
                    {row.status === "pending" && <span className="text-[#7F91B5]">Pending</span>}
                    {row.status === "skipped" && <span className="text-[#94A8CE]">Skipped</span>}
                    {row.status === "stopped" && <span className="text-[#FBBF24]">Stopped</span>}
                    {row.status === "running" && (
                      <span className="inline-flex items-center gap-1 text-[#38F2CF] font-medium">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        Running
                      </span>
                    )}
                    {row.status === "done" && (
                      <span className="inline-flex items-center gap-1 text-[#4ADE80] font-medium">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {row.fallbackMode
                          ? "Fallback"
                          : row.dataSource === "saved"
                            ? "Saved"
                            : row.dataSource === "cache"
                              ? "Cached"
                              : "Done"}
                      </span>
                    )}
                    {row.status === "error" && (
                      <span className="inline-flex items-center gap-1 text-[#FDA4AF] font-medium">
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        Error
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-3 text-right align-top font-mono tabular-nums text-[#C2CEE8]">
                    {row.status === "done" ? `${(row.elapsedMs / 1000).toFixed(2)}s` : "—"}
                  </td>
                  <td className="px-3 py-3 text-right align-top font-mono tabular-nums text-[#C2CEE8]">
                    {row.status === "done" ? row.confirmedCount : "—"}
                  </td>
                  <td className="px-3 py-3 text-right align-top font-mono tabular-nums">
                    {row.status === "done" ? (
                      <span
                        className={
                          row.quotesVerifiedPct === 100
                            ? "text-[#4ADE80] font-medium"
                            : "text-[#FBBF24] font-medium"
                        }
                      >
                        {row.quotesVerifiedPct}% ({row.quotesMatched}/{row.quotesTotal})
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-3 py-3 text-right align-top font-mono tabular-nums text-[#C2CEE8]">
                    {row.status === "done"
                      ? `${row.accuracyPct}% (${row.accuracyMatched}/${row.accuracyTotal})`
                      : "—"}
                  </td>
                  <td className="px-4 py-3 align-top text-[11px] max-w-xs">
                    {row.status === "done" && row.failures.length === 0 ? (
                      <span className="text-[#4ADE80]">
                        All expected checks passed
                        {row.dataSource === "cache" ? " · Reused" : ""}
                      </span>
                    ) : row.failures.length > 0 ? (
                      <ul className={`space-y-0.5 ${row.status === "skipped" ? "text-[#94A8CE]" : "text-[#FDA4AF]"}`}>
                        {row.failures.map((f, fIdx) => (
                          <li key={fIdx}>{f}</li>
                        ))}
                      </ul>
                    ) : (
                      <span className="text-[#7F91B5]">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-[#94A8CE] flex items-center gap-1.5">
        <AlertTriangle className="h-3.5 w-3.5 text-[#FBBF24] shrink-0" aria-hidden="true" />
        Initial prototype evaluation on a small test set, not proof of general accuracy.
      </p>

      {selfChecks && (
        <section
          aria-label="Deterministic self-check results"
          className="glass-panel rounded-2xl p-5 space-y-3 animate-card-in"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="section-tag mb-1">Unit Self-Checks</span>
              <h2 className="text-base font-semibold text-white">
                Validator, multi-domain, conflicts, guard &amp; backup checks
              </h2>
            </div>
            <span className="text-xs font-semibold tabular-nums text-[#4ADE80]">
              {selfChecks.filter((c) => c.passed).length} of {selfChecks.length} passed
            </span>
          </div>

          <ul className="divide-y divide-white/10">
            {selfChecks.map((check) => (
              <li key={check.id} className="flex items-start justify-between gap-3 py-2.5">
                <div className="flex items-start gap-2.5 min-w-0">
                  {check.passed ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 text-[#4ADE80] shrink-0" aria-hidden="true" />
                  ) : (
                    <XCircle className="mt-0.5 h-4 w-4 text-[#FB7185] shrink-0" aria-hidden="true" />
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-white">{check.name}</p>
                    <p className="text-[11px] text-[#94A8CE]">{check.detail}</p>
                  </div>
                </div>
                <span className="shrink-0 rounded-full border border-white/12 bg-white/6 px-2.5 py-0.5 text-[10px] font-medium text-[#CBD5E1]">
                  {check.category}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
