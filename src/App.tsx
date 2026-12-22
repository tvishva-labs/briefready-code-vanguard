import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  Clock,
  Loader2,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { AgentActivityPanel } from "./components/AgentActivityPanel.tsx";
import { AgentStepsPanel } from "./components/AgentStepsPanel.tsx";
import { AgentWorkflow } from "./components/AgentWorkflow.tsx";
import { AmbientBackdrop } from "./components/AmbientBackdrop.tsx";
import { AnalysisSkeleton } from "./components/AnalysisSkeleton.tsx";
import { AssumptionGuardPanel } from "./components/AssumptionGuardPanel.tsx";
import { BriefAndDeliverables } from "./components/BriefAndDeliverables.tsx";
import { ClientReplyPanel } from "./components/ClientReplyPanel.tsx";
import { Header, type AppTab } from "./components/Header.tsx";
import { HeroShowcase } from "./components/HeroShowcase.tsx";
import { HowItStaysHonestTab } from "./components/HowItStaysHonestTab.tsx";
import { OriginalRequestPanel } from "./components/OriginalRequestPanel.tsx";
import { PointCardsSection } from "./components/PointCardsSection.tsx";
import { RankedQuestionsPanel } from "./components/RankedQuestionsPanel.tsx";
import { ReadinessCard } from "./components/ReadinessCard.tsx";
import { RobotMascot3D, type RobotMood } from "./components/RobotMascot3D.tsx";
import { TestLabTab } from "./components/TestLabTab.tsx";
import { SAMPLE_REQUESTS } from "./data/samples.ts";
import { getAiCallCount, subscribeAiCallCount } from "./services/gemini.ts";
import {
  recalculateState,
  resolveUnclearPoint,
  runAnalysis,
  runAnalysisFromSavedExtraction,
  updateChecklistDecision,
  updateFromReply,
} from "./services/orchestrator.ts";
import type { AgentState, AgentStep, ChecklistId, ReviewStatus } from "./types.ts";

const MAX_REQUEST_CHARS = 3000;
const LIVE_COOLDOWN_SECONDS = 10;

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>("analyse");
  const [requestText, setRequestText] = useState("");
  const [selectedSampleId, setSelectedSampleId] = useState("");
  const [simulateFailure, setSimulateFailure] = useState(false);

  const [agentState, setAgentState] = useState<AgentState | null>(null);
  const [liveSteps, setLiveSteps] = useState<AgentStep[]>([]);
  const [isAnalysing, setIsAnalysing] = useState(false);
  const [isUpdatingReply, setIsUpdatingReply] = useState(false);
  const [replyError, setReplyError] = useState<string | undefined>(undefined);

  const [aiCallCount, setAiCallCount] = useState<number>(() => getAiCallCount());
  const [cooldownRemaining, setCooldownRemaining] = useState(0);
  const [rateLimitInfo, setRateLimitInfo] = useState<{ remaining: number; message: string } | null>(null);

  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);
  const [pulseKey, setPulseKey] = useState(0);
  const [hoveredGroup, setHoveredGroup] = useState<"confirmed" | "unclear" | "missing" | null>(null);
  const inputSectionRef = useRef<HTMLElement | null>(null);
  const replySectionRef = useRef<HTMLDivElement | null>(null);
  const inFlightRef = useRef(false);
  const cooldownTimerRef = useRef<number | null>(null);
  const rateLimitTimerRef = useRef<number | null>(null);
  const rateLimitResolveRef = useRef<(() => void) | null>(null);

  useEffect(() => subscribeAiCallCount(setAiCallCount), []);

  useEffect(() => {
    return () => {
      if (cooldownTimerRef.current !== null) window.clearInterval(cooldownTimerRef.current);
      if (rateLimitTimerRef.current !== null) window.clearInterval(rateLimitTimerRef.current);
      rateLimitResolveRef.current?.();
      rateLimitResolveRef.current = null;
    };
  }, []);

  const startCooldown = useCallback((seconds = LIVE_COOLDOWN_SECONDS) => {
    if (cooldownTimerRef.current !== null) {
      window.clearInterval(cooldownTimerRef.current);
      cooldownTimerRef.current = null;
    }
    setCooldownRemaining(seconds);
    const endsAt = Date.now() + seconds * 1000;
    cooldownTimerRef.current = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      setCooldownRemaining(left);
      if (left <= 0 && cooldownTimerRef.current !== null) {
        window.clearInterval(cooldownTimerRef.current);
        cooldownTimerRef.current = null;
      }
    }, 250);
  }, []);

  const waitForRateLimitCountdown = useCallback((seconds: number, message: string): Promise<void> => {
    if (rateLimitTimerRef.current !== null) {
      window.clearInterval(rateLimitTimerRef.current);
      rateLimitTimerRef.current = null;
    }
    if (rateLimitResolveRef.current) {
      rateLimitResolveRef.current();
      rateLimitResolveRef.current = null;
    }

    const total = Math.max(1, Math.ceil(seconds));
    setRateLimitInfo({ remaining: total, message });
    const endsAt = Date.now() + total * 1000;

    return new Promise((resolve) => {
      rateLimitResolveRef.current = resolve;
      rateLimitTimerRef.current = window.setInterval(() => {
        const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
        if (left <= 0) {
          if (rateLimitTimerRef.current !== null) {
            window.clearInterval(rateLimitTimerRef.current);
            rateLimitTimerRef.current = null;
          }
          setRateLimitInfo(null);
          rateLimitResolveRef.current = null;
          resolve();
        } else {
          setRateLimitInfo({ remaining: left, message });
        }
      }, 250);
    });
  }, []);

  const handleSelectPoint = useCallback((pointId: string) => {
    setSelectedPointId(pointId);
    setPulseKey((k) => k + 1);
  }, []);

  const handleLoadSample = (sampleId: string) => {
    setSelectedSampleId(sampleId);
    const found = SAMPLE_REQUESTS.find((s) => s.id === sampleId);
    if (found) {
      setRequestText(found.text);
    }
  };

  const selectedSample = useMemo(
    () => SAMPLE_REQUESTS.find((s) => s.id === selectedSampleId) ?? null,
    [selectedSampleId],
  );

  const hasSavedResultForCurrentText = Boolean(
    selectedSample?.savedExtraction && requestText.trim() === selectedSample.text.trim(),
  );

  const isAnalyseBlocked =
    !requestText.trim() ||
    isAnalysing ||
    cooldownRemaining > 0 ||
    Boolean(rateLimitInfo && rateLimitInfo.remaining > 0);

  const runAnalysisForText = async (textToRun: string) => {
    if (!textToRun.trim() || inFlightRef.current || isAnalysing || cooldownRemaining > 0) return;
    if (rateLimitInfo && rateLimitInfo.remaining > 0) return;

    inFlightRef.current = true;
    setIsAnalysing(true);
    setLiveSteps([]);
    setReplyError(undefined);
    setSelectedPointId(null);

    const callsBefore = getAiCallCount();
    try {
      const result = await runAnalysis(
        textToRun,
        { simulateFailure },
        {
          onStep: (step) => {
            setLiveSteps((prev) => [...prev, step]);
          },
          onRateLimitWait: waitForRateLimitCountdown,
        },
      );

      setAgentState(result);
      const madeLiveCall = getAiCallCount() > callsBefore;
      if (madeLiveCall && result.dataSource === "live") {
        startCooldown(LIVE_COOLDOWN_SECONDS);
      }
    } finally {
      inFlightRef.current = false;
      setIsAnalysing(false);
    }
  };

  const handleUseSavedResult = async () => {
    if (!selectedSample?.savedExtraction || inFlightRef.current || isAnalysing) return;
    inFlightRef.current = true;
    setIsAnalysing(true);
    setLiveSteps([]);
    setReplyError(undefined);
    setSelectedPointId(null);

    try {
      const result = await runAnalysisFromSavedExtraction(
        selectedSample.text,
        selectedSample.savedExtraction,
        {
          onStep: (step) => {
            setLiveSteps((prev) => [...prev, step]);
          },
        },
      );
      setAgentState(result);
    } finally {
      inFlightRef.current = false;
      setIsAnalysing(false);
    }
  };

  const handleAnalyse = async () => {
    await runAnalysisForText(requestText);
  };

  const handleTryBakerySample = () => {
    const bakery = SAMPLE_REQUESTS[0];
    setSelectedSampleId(bakery.id);
    setRequestText(bakery.text);
    requestAnimationFrame(() => {
      inputSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const handleJumpToWorkspace = () => {
    inputSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleClearSession = () => {
    if (rateLimitTimerRef.current !== null) {
      window.clearInterval(rateLimitTimerRef.current);
      rateLimitTimerRef.current = null;
    }
    rateLimitResolveRef.current?.();
    rateLimitResolveRef.current = null;
    setRateLimitInfo(null);
    setRequestText("");
    setSelectedSampleId("");
    setAgentState(null);
    setLiveSteps([]);
    setReplyError(undefined);
    setSelectedPointId(null);
    setHoveredGroup(null);
    setPulseKey(0);
    setIsAnalysing(false);
    setIsUpdatingReply(false);
    inFlightRef.current = false;
  };

  const handleUpdatePointReview = (pointId: string, status: ReviewStatus) => {
    setAgentState((prev) => {
      if (!prev) return prev;
      const nextPoints = prev.points.map((p) =>
        p.id === pointId ? { ...p, reviewStatus: status } : p,
      );
      return recalculateState(prev, { points: nextPoints });
    });
  };

  const handleEditPointText = (pointId: string, newText: string, newReason?: string) => {
    setAgentState((prev) => {
      if (!prev) return prev;
      const nextPoints = prev.points.map((p) =>
        p.id === pointId
          ? {
              ...p,
              text: newText,
              reason: newReason !== undefined ? newReason : p.reason,
              reviewStatus: "approved" as ReviewStatus,
            }
          : p,
      );
      return recalculateState(prev, { points: nextPoints });
    });
  };

  const handleResolveUnclear = (
    pointId: string,
    input: { clarifiedValue: string; evidenceQuote: string; reason?: string; approve: boolean },
  ) => {
    setAgentState((prev) => {
      if (!prev) return prev;
      return resolveUnclearPoint(prev, pointId, input).nextState;
    });
  };

  const handleJumpToReply = useCallback(() => {
    replySectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, []);

  const handleUpdateDecisionReview = (checklistId: ChecklistId, status: ReviewStatus) => {
    setAgentState((prev) => {
      if (!prev) return prev;
      const action = status === "approved" ? "approve" : status === "rejected" ? "reject" : "reset";
      return updateChecklistDecision(prev, checklistId, { action }).nextState;
    });
  };

  const handleEditDecisionNote = (checklistId: ChecklistId, newText: string) => {
    setAgentState((prev) => {
      if (!prev) return prev;
      return updateChecklistDecision(prev, checklistId, { action: "edit", value: newText }).nextState;
    });
  };

  const handleBriefChange = (nextText: string) => {
    setAgentState((prev) => {
      if (!prev) return prev;
      return { ...prev, briefText: nextText, briefEdited: true };
    });
  };

  const handleResetBrief = () => {
    setAgentState((prev) => {
      if (!prev) return prev;
      return recalculateState(prev, { briefEdited: false });
    });
  };

  const handleToggleDeliverable = (id: string) => {
    setAgentState((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        deliverables: prev.deliverables.map((d) =>
          d.id === id ? { ...d, checked: !d.checked } : d,
        ),
      };
    });
  };

  const handleSubmitReply = async (replyText: string) => {
    if (!agentState || isUpdatingReply || (rateLimitInfo && rateLimitInfo.remaining > 0)) return;
    setIsUpdatingReply(true);
    setReplyError(undefined);

    const { nextState, error, rateLimitRetryAfterSeconds } = await updateFromReply(
      agentState,
      replyText,
      { simulateFailure },
    );

    setAgentState(nextState);
    if (error) {
      setReplyError(error);
    }
    if (rateLimitRetryAfterSeconds && rateLimitRetryAfterSeconds > 0) {
      void waitForRateLimitCountdown(rateLimitRetryAfterSeconds, error || "API rate limit reached (429).");
    }
    setIsUpdatingReply(false);
  };

  // Derive real 3D robot mood from actual user/agent state (never faked!)
  const robotMood: RobotMood = useMemo(() => {
    if (isAnalysing || isUpdatingReply) return "scanning";
    if (hoveredGroup === "missing") return "pointing";
    if (hoveredGroup === "unclear") return "thinking";
    if (hoveredGroup === "confirmed") return "happy";
    if (agentState?.status === "complete") {
      const missingCount = agentState.decisions.filter((d) => d.state === "missing").length;
      const unclearCount = agentState.points.filter((p) => p.kind === "unclear" && p.reviewStatus !== "rejected").length;
      if (agentState.readiness.score >= 75) return "happy";
      if (unclearCount > 0 && missingCount === 0) return "thinking";
      if (missingCount > 0) return "pointing";
      return "happy";
    }
    if (requestText.trim().length > 0) return "curious";
    return "idle";
  }, [isAnalysing, isUpdatingReply, hoveredGroup, agentState, requestText]);

  const robotStatusLabel = useMemo(() => {
    if (isAnalysing) return "Scanning brief & verifying quotes...";
    if (isUpdatingReply) return "Processing client reply...";
    if (hoveredGroup === "missing") return "Missing details detected";
    if (hoveredGroup === "unclear") return "Clarification needed";
    if (hoveredGroup === "confirmed") return "Verified by source quote";
    if (agentState?.status === "complete") {
      return `Readiness ${agentState.readiness.score}/100 · ${agentState.readiness.verdict}`;
    }
    if (requestText.trim().length > 0) return "Curious — ready to analyse";
    return "Standing by for a client brief";
  }, [isAnalysing, isUpdatingReply, hoveredGroup, agentState, requestText]);

  const progressPct = isAnalysing
    ? Math.min(92, Math.max(12, liveSteps.length * 16))
    : agentState?.status === "complete"
      ? 100
      : 0;

  const displayedSteps = isAnalysing ? liveSteps : agentState?.steps ?? [];
  const hasSession = Boolean(requestText || agentState);

  return (
    <div className="briefready-canvas relative min-h-screen flex flex-col text-[#F6F9FF]">
      <AmbientBackdrop />

      <div className="relative z-10 flex min-h-screen flex-col">
        <Header
          activeTab={activeTab}
          onTabChange={setActiveTab}
          onClearSession={handleClearSession}
          hasSession={hasSession}
        />

        <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {activeTab === "analyse" && (
            <div className="space-y-8">
              {/* Hero section with prominent 3D robot & floating dashboard */}
              {!agentState && !isAnalysing && (
                <HeroShowcase
                  robotMood={robotMood}
                  onTryBakerySample={handleTryBakerySample}
                  onSeeHonesty={() => setActiveTab("how-it-works")}
                  onJumpToWorkspace={handleJumpToWorkspace}
                />
              )}

              {/* Animated Agentic AI Workflow */}
              <AgentWorkflow
                steps={displayedSteps}
                isAnalysing={isAnalysing || isUpdatingReply}
                isComplete={agentState?.status === "complete" && !isAnalysing && !isUpdatingReply}
                compact={Boolean(agentState)}
              />

              {/* Input section with live brief scanning laser beam + traveling particles + compact robot assistant */}
              <section
                ref={inputSectionRef}
                aria-label="Client request input"
                className="glass-panel rounded-2xl p-5 sm:p-6 scroll-mt-24"
              >
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                  {/* Left: Request input + scanning beam */}
                  <div className="lg:col-span-8 space-y-4">
                    <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
                      <div>
                        <span className="section-tag mb-2">Intake Workspace</span>
                        <h2 className="text-xl sm:text-2xl font-bold text-white">
                          Paste a client request
                        </h2>
                        <p className="mt-1 text-sm font-light text-[#B8C4E0]">
                          WhatsApp message, email, or DM &mdash; every confirmed point is checked word-for-word against the source text.
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <label htmlFor="sample-select" className="text-xs font-medium text-[#C2CEE8] whitespace-nowrap">
                          Load sample
                        </label>
                        <select
                          id="sample-select"
                          value={selectedSampleId}
                          onChange={(e) => handleLoadSample(e.target.value)}
                          className="rounded-full border border-[#00F5D4]/30 bg-[#050C1E] px-4 py-2 text-xs font-medium text-white hover:border-[#00F5D4]/70 min-w-[205px] cursor-pointer"
                        >
                          <option value="">Choose a preset...</option>
                          {SAMPLE_REQUESTS.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="relative overflow-hidden rounded-xl border border-[#2563FF]/35 bg-[#040A1A]">
                      {/* Cyan scanning laser beam active ONLY during real analysis */}
                      {isAnalysing && (
                        <div
                          aria-hidden="true"
                          className="animate-scan-beam pointer-events-none absolute inset-x-0 z-10 h-14 bg-gradient-to-b from-transparent via-[#00F5D4]/30 to-transparent"
                        >
                          <div className="absolute top-1/2 inset-x-0 h-[2px] bg-[#00F5D4] shadow-[0_0_18px_#00F5D4,0_0_32px_#00F5D4]" />
                        </div>
                      )}

                      <label htmlFor="client-request-textarea" className="sr-only">
                        Client request text
                      </label>
                      <textarea
                        id="client-request-textarea"
                        value={requestText}
                        onChange={(e) => setRequestText(e.target.value.slice(0, MAX_REQUEST_CHARS))}
                        placeholder="Paste the client's message here (e.g. I own a bakery and need a modern website...)"
                        rows={5}
                        maxLength={MAX_REQUEST_CHARS}
                        className="relative z-0 w-full bg-transparent p-4 text-sm font-light leading-relaxed text-white placeholder:text-[#6B7DA3] focus:outline-none"
                      />
                    </div>

                    {/* Traveling particles from textarea toward robot while analysing */}
                    {isAnalysing && (
                      <div aria-hidden="true" className="hidden lg:block relative h-0">
                        {[0, 0.35, 0.7, 1.05].map((delay, idx) => (
                          <span
                            key={idx}
                            className="animate-travel-particle absolute right-4 -top-24 h-2 w-2 rounded-full bg-[#00F5D4] shadow-[0_0_12px_#00F5D4]"
                            style={{ animationDelay: `${delay}s` }}
                          />
                        ))}
                      </div>
                    )}

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                        <span className="text-xs text-[#94A8CE] tabular-nums">
                          {requestText.length} / {MAX_REQUEST_CHARS} characters
                        </span>

                        <label className="inline-flex items-center gap-2 text-xs text-[#C2CEE8] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={simulateFailure}
                            onChange={(e) => setSimulateFailure(e.target.checked)}
                            className="h-4 w-4 rounded border-white/25 bg-[#070E20] accent-[#F43F5E]"
                          />
                          <span>Simulate API failure (demo fallback)</span>
                        </label>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5">
                        {hasSavedResultForCurrentText && (
                          <button
                            type="button"
                            onClick={handleUseSavedResult}
                            disabled={isAnalysing}
                            aria-label="Use saved result with no AI call"
                            className="cta-ghost inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 text-xs sm:text-sm font-medium disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Archive className="h-4 w-4 text-[#00F5D4]" aria-hidden="true" />
                            Use saved result (no AI call)
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={handleAnalyse}
                          disabled={isAnalyseBlocked}
                          aria-label={
                            hasSavedResultForCurrentText
                              ? "Run live analysis using Gemini"
                              : "Analyse client request"
                          }
                          className="cta-mint inline-flex items-center justify-center gap-2 rounded-full px-6 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {isAnalysing ? (
                            rateLimitInfo && rateLimitInfo.remaining > 0 ? (
                              <>
                                <Clock className="h-4 w-4" aria-hidden="true" />
                                Rate limit ({rateLimitInfo.remaining}s)
                              </>
                            ) : (
                              <>
                                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                Scanning brief...
                              </>
                            )
                          ) : rateLimitInfo && rateLimitInfo.remaining > 0 ? (
                            <>
                              <Clock className="h-4 w-4" aria-hidden="true" />
                              Wait {rateLimitInfo.remaining}s
                            </>
                          ) : cooldownRemaining > 0 ? (
                            <>
                              <Clock className="h-4 w-4" aria-hidden="true" />
                              Cooldown {cooldownRemaining}s
                            </>
                          ) : (
                            <>
                              {hasSavedResultForCurrentText ? "Run live analysis" : "Analyse request"}
                              <ArrowRight className="h-4 w-4" aria-hidden="true" />
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    <p className="text-[11px] text-[#94A8CE] border-t border-white/10 pt-3">
                      Privacy note: Your request text is sent to Google&apos;s Gemini API for analysis. Nothing is stored by this app.
                    </p>
                  </div>

                  {/* Right: Live 3D Robot Companion + Live Agentic Activity Indicator */}
                  <div className="lg:col-span-4 flex flex-col items-center gap-3 border-t lg:border-t-0 lg:border-l border-white/10 pt-5 lg:pt-0 lg:pl-6">
                    <RobotMascot3D
                      mood={robotMood}
                      size="compact"
                      statusLabel={robotStatusLabel}
                    />
                    <div className="w-full">
                      <AgentActivityPanel
                        isAnalysing={isAnalysing || isUpdatingReply}
                        isComplete={agentState?.status === "complete" && !isAnalysing && !isUpdatingReply}
                        steps={displayedSteps}
                        progressPct={progressPct}
                      />
                    </div>
                  </div>
                </div>
              </section>

              {/* Live 429 rate-limit countdown banner */}
              {rateLimitInfo && rateLimitInfo.remaining > 0 && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#F43F5E]/60 bg-[#F43F5E]/15 px-4 py-3 flex items-start gap-2.5 text-sm text-[#FECDD3] animate-card-in shadow-[0_0_24px_rgba(244,63,94,0.18)]"
                >
                  <Clock className="mt-0.5 h-4 w-4 text-[#FB7185] shrink-0" aria-hidden="true" />
                  <div>
                    <span className="font-semibold">
                      Rate limit reached (429). Waiting {rateLimitInfo.remaining}s before falling back to limited rule-based mode.
                    </span>
                    <span className="block text-xs mt-0.5 text-[#FDA4AF] tabular-nums">
                      {rateLimitInfo.message} Analyse is disabled until the countdown ends.
                    </span>
                  </div>
                </div>
              )}

              {/* Saved result banner */}
              {!isAnalysing && agentState?.dataSource === "saved" && (
                <div
                  role="status"
                  className="rounded-xl border border-[#00F5D4]/45 bg-[#00F5D4]/10 px-4 py-3 flex items-center gap-2.5 text-sm text-[#CCFBF1] animate-card-in"
                >
                  <Archive className="h-4 w-4 text-[#00F5D4] shrink-0" aria-hidden="true" />
                  <span className="font-medium">
                    Saved result from an earlier live run, not generated now.
                  </span>
                </div>
              )}

              {/* Reused cache banner */}
              {!isAnalysing && agentState?.dataSource === "cache" && (
                <div
                  role="status"
                  className="rounded-xl border border-[#38BDF8]/45 bg-[#38BDF8]/10 px-4 py-3 flex items-center gap-2.5 text-sm text-[#E0F2FE] animate-card-in"
                >
                  <ShieldCheck className="h-4 w-4 text-[#38BDF8] shrink-0" aria-hidden="true" />
                  <span className="font-medium">Result reused, no new AI call</span>
                </div>
              )}

              {/* Fallback mode banner */}
              {agentState?.fallbackMode && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#FBBF24]/55 bg-[#FBBF24]/12 px-4 py-3 flex items-start gap-2.5 text-sm text-[#FEF08A] animate-card-in shadow-[0_0_24px_rgba(245,158,11,0.14)]"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 text-[#FBBF24] shrink-0" aria-hidden="true" />
                  <div>
                    <span className="font-semibold">
                      AI extraction unavailable. Limited rule-based mode. It cannot extract requirements like the AI workflow.
                    </span>
                    {agentState.fallbackReason && (
                      <span className="block text-xs mt-0.5 text-[#FDE68A]/85">
                        Reason: {agentState.fallbackReason}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Prompt injection banner */}
              {agentState?.injectionDetected && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#F43F5E]/60 bg-[#F43F5E]/15 px-4 py-3 flex items-start gap-2.5 text-sm text-[#FECDD3] animate-card-in shadow-[0_0_24px_rgba(244,63,94,0.18)]"
                >
                  <ShieldAlert className="mt-0.5 h-4 w-4 text-[#FB7185] shrink-0" aria-hidden="true" />
                  <div>
                    <span className="font-semibold">
                      Instruction-like text found in the request. It was treated as data and ignored.
                    </span>
                    {agentState.injectionMatches.length > 0 && (
                      <span className="block text-xs mt-0.5 text-[#FDA4AF]">
                        Flagged phrases: {agentState.injectionMatches.map((m) => `"${m}"`).join(", ")}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Loading state with live steps */}
              {isAnalysing && (
                <div className="space-y-4">
                  {liveSteps.length > 0 && <AgentStepsPanel steps={liveSteps} totalElapsedMs={0} />}
                  <AnalysisSkeleton />
                </div>
              )}

              {/* Unsupported project type */}
              {!isAnalysing && agentState?.status === "unsupported" && (
                <div className="glass-panel rounded-2xl p-6 space-y-4 animate-card-in">
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="mt-0.5 h-5 w-5 text-[#FBBF24] shrink-0" aria-hidden="true" />
                    <div>
                      <h2 className="text-base font-semibold text-white">
                        {agentState.unsupportedMessage}
                      </h2>
                      <p className="mt-1 text-xs font-light text-[#94A8CE]">
                        Include website terms such as &ldquo;website&rdquo;, &ldquo;landing page&rdquo;, &ldquo;web page&rdquo;, or &ldquo;site&rdquo;, or pick a sample above.
                      </p>
                    </div>
                  </div>
                  <AgentStepsPanel steps={agentState.steps} totalElapsedMs={agentState.totalElapsedMs} />
                </div>
              )}

              {/* Subtle idle helper */}
              {!isAnalysing && !agentState && (
                <div className="flex items-center justify-center gap-2 text-xs text-[#94A8CE] py-1">
                  <ShieldCheck className="h-4 w-4 text-[#00F5D4]" aria-hidden="true" />
                  <span>
                    Paste a message or click <strong className="text-white font-medium">Try the bakery sample</strong> to watch the 3D AI agent scan and verify every quote.
                  </span>
                </div>
              )}

              {/* Full two-column workspace after analysis */}
              {!isAnalysing && agentState?.status === "complete" && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  <div className="lg:col-span-5">
                    <OriginalRequestPanel
                      originalText={agentState.originalText}
                      points={agentState.points}
                      vagueHighlights={agentState.vagueHighlights}
                      replies={agentState.replies}
                      selectedPointId={selectedPointId}
                      pulseKey={pulseKey}
                      onSelectPoint={handleSelectPoint}
                    />
                  </div>

                  <div className="lg:col-span-7 space-y-6">
                    <ReadinessCard state={agentState} />

                    <PointCardsSection
                      points={agentState.points}
                      decisions={agentState.decisions}
                      originalText={agentState.originalText}
                      replies={agentState.replies}
                      selectedPointId={selectedPointId}
                      onSelectPoint={handleSelectPoint}
                      onUpdatePointReview={handleUpdatePointReview}
                      onEditPointText={handleEditPointText}
                      onResolveUnclear={handleResolveUnclear}
                      onJumpToReply={handleJumpToReply}
                      onUpdateDecisionReview={handleUpdateDecisionReview}
                      onEditDecisionNote={handleEditDecisionNote}
                      onHoverGroup={setHoveredGroup}
                    />

                    <AssumptionGuardPanel assumptions={agentState.assumptions} />

                    <AgentStepsPanel
                      steps={agentState.steps}
                      totalElapsedMs={agentState.totalElapsedMs}
                    />

                    <BriefAndDeliverables
                      briefText={agentState.briefText}
                      briefEdited={agentState.briefEdited}
                      briefFields={agentState.briefFields}
                      changedFieldKeys={agentState.changedFieldKeys}
                      deliverables={agentState.deliverables}
                      onBriefChange={handleBriefChange}
                      onResetBrief={handleResetBrief}
                      onToggleDeliverable={handleToggleDeliverable}
                    />

                    <RankedQuestionsPanel questions={agentState.questions} />

                    <div ref={replySectionRef} className="scroll-mt-24">
                      <ClientReplyPanel
                        replies={agentState.replies}
                        latestChanges={agentState.latestChanges}
                        isUpdating={isUpdatingReply}
                        errorMessage={replyError}
                        onSubmitReply={handleSubmitReply}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === "test-lab" && <TestLabTab simulateFailure={simulateFailure} />}

          {activeTab === "how-it-works" && <HowItStaysHonestTab />}
        </main>

        <footer className="border-t border-white/10 bg-[#030817]/88 py-5 backdrop-blur-md">
          <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#94A8CE]">
            <span>
              BriefReady &middot; CodeWarriors India 2026 BuildX, Round 2 &middot; Team Code Vanguard &middot; Agentic AI
            </span>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="tabular-nums text-[#C2CEE8]">
                AI calls used this session: <strong className="text-[#00F5D4] font-semibold">{aiCallCount}</strong>
              </span>
              <span aria-hidden="true" className="hidden sm:inline text-white/20">&middot;</span>
              <span>No logins &middot; No storage &middot; In-memory session only</span>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
