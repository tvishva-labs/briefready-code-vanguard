import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  CheckCircle2,
  Clock,
  Download,
  Loader2,
  Save,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { AgentActivityPanel } from "./components/AgentActivityPanel.tsx";
import { AgentStepsPanel } from "./components/AgentStepsPanel.tsx";
import { AgentWorkflow } from "./components/AgentWorkflow.tsx";
import { AmbientBackdrop } from "./components/AmbientBackdrop.tsx";
import { AnalysisSkeleton } from "./components/AnalysisSkeleton.tsx";
import { AssumptionGuardPanel } from "./components/AssumptionGuardPanel.tsx";
import { BriefAndDeliverables } from "./components/BriefAndDeliverables.tsx";
import { ClientReplyPanel } from "./components/ClientReplyPanel.tsx";
import { ConflictsPanel } from "./components/ConflictsPanel.tsx";
import { DecisionHistoryPanel } from "./components/DecisionHistoryPanel.tsx";
import { GuestLimitModal, type GuestLimitModalReason } from "./components/GuestLimitModal.tsx";
import { Header, type AppTab } from "./components/Header.tsx";
import { HeroShowcase } from "./components/HeroShowcase.tsx";
import { HowItStaysHonestTab } from "./components/HowItStaysHonestTab.tsx";
import { LoginPage } from "./components/LoginPage.tsx";
import { OriginalRequestPanel } from "./components/OriginalRequestPanel.tsx";
import { PointCardsSection } from "./components/PointCardsSection.tsx";
import { PrintableBriefReport } from "./components/PrintableBriefReport.tsx";
import { RankedQuestionsPanel } from "./components/RankedQuestionsPanel.tsx";
import { ReadinessCard } from "./components/ReadinessCard.tsx";
import type { RobotMood } from "./components/RobotMascot3D.tsx";

const RobotMascot3D = lazy(() =>
  import("./components/RobotMascot3D.tsx").then((m) => ({ default: m.RobotMascot3D })),
);
const MyProjectsPanel = lazy(() =>
  import("./components/MyProjectsPanel.tsx").then((m) => ({ default: m.MyProjectsPanel })),
);
const TestLabTab = lazy(() =>
  import("./components/TestLabTab.tsx").then((m) => ({ default: m.TestLabTab })),
);
import { useAuth } from "./context/AuthContext.tsx";
import { CATEGORY_LABELS } from "./data/checklist.ts";
import { GUEST_ANALYSIS_LIMIT } from "./data/limits.ts";
import { SAMPLE_REQUESTS } from "./data/samples.ts";
import {
  DEMO_MODE_FALLBACK_REASON,
  GeminiServiceError,
  getAiCallCount,
  isSimulatedFallbackReason,
  LONG_REQUEST_NOTICE_CHARS,
  subscribeAiCallCount,
  subscribeGuestUsage,
} from "./services/gemini.ts";
import { getOpenContradictionChecklistIds } from "./services/conflicts.ts";
import { buildJudgeDemo } from "./services/judgeDemo.ts";
import { exportBriefAsPdf } from "./services/printableBrief.ts";
import { computeReplyComparison, type ReplyComparisonSummary } from "./services/replyComparison.ts";
import {
  applyReplyExtraction,
  clearAnalysisCache,
  isUnclearPointResolved,
  recalculateState,
  resolveProjectIssue,
  resolveUnclearPoint,
  retryFailedChunks,
  runAnalysis,
  runAnalysisFromSavedExtraction,
  updateChecklistDecision,
  updateFromReply,
} from "./services/orchestrator.ts";
import {
  buildBackupPayload,
  claimGuestProjects,
  computeProjectStateSignature,
  createSavedProject,
  fetchGuestUsage,
  fetchProjectHistory,
  fetchSavedProject,
  fetchStorageInfo,
  getProjectNameSaveState,
  hasStoredWorkspaceKey,
  listSavedProjects,
  MAX_PROJECT_NAME_LENGTH,
  type StorageInfo,
  updateSavedProject,
} from "./services/projectsApi.ts";
import type {
  AgentState,
  AgentStep,
  ChecklistId,
  IssueResolution,
  ProjectCategory,
  ReviewStatus,
  SavedProjectSummary,
} from "./types.ts";

const MAX_REQUEST_CHARS = 3000;
const LIVE_COOLDOWN_SECONDS = 10;

export default function App() {
  const {
    mode: authMode,
    user,
    isGuest,
    leaveGuestMode,
    signOutUser,
    registerBoundaryListener,
  } = useAuth();
  const [activeTab, setActiveTab] = useState<AppTab>("analyse");
  const [requestText, setRequestText] = useState("");
  const [selectedSampleId, setSelectedSampleId] = useState("");
  const [simulateFailure, setSimulateFailure] = useState(false);

  const [agentState, setAgentState] = useState<AgentState | null>(null);
  const [liveSteps, setLiveSteps] = useState<AgentStep[]>([]);
  const [isAnalysing, setIsAnalysing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | undefined>(undefined);
  const [isUpdatingReply, setIsUpdatingReply] = useState(false);
  const [replyError, setReplyError] = useState<string | undefined>(undefined);
  const [replyComparison, setReplyComparison] = useState<ReplyComparisonSummary | null>(null);

  const [aiCallCount, setAiCallCount] = useState<number>(() => getAiCallCount());
  const [cooldownRemaining, setCooldownRemaining] = useState(0);
  const [rateLimitInfo, setRateLimitInfo] = useState<{ remaining: number; message: string } | null>(null);

  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);
  const [pulseKey, setPulseKey] = useState(0);
  const [hoveredGroup, setHoveredGroup] = useState<"confirmed" | "unclear" | "missing" | null>(null);
  const [batchApproveUndo, setBatchApproveUndo] = useState<Array<{ id: string; prevStatus: ReviewStatus }> | null>(null);
  const [mobileResultTab, setMobileResultTab] = useState<"questions" | "requirements" | "conflicts" | "brief">("questions");
  const [downloadingBackup, setDownloadingBackup] = useState(false);
  const [isDemoPreview, setIsDemoPreview] = useState(false);
  const [loadingJudgeDemo, setLoadingJudgeDemo] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const savedWorkSnapshotRef = useRef<{
    requestText: string;
    selectedSampleId: string;
    agentState: AgentState | null;
    replyComparison: ReplyComparisonSummary | null;
    projectNameDraft: string;
    saveStatus: "idle" | "saving" | "saved" | "error";
    saveError: string | undefined;
    lastSavedSig: string | null;
    lastSavedHistCount: number;
    liveSteps: AgentStep[];
    batchApproveUndo: Array<{ id: string; prevStatus: ReviewStatus }> | null;
  } | null>(null);

  // Phase 3: Persistent project memory state (never saves until user clicks Save Project)
  const [savedProjects, setSavedProjects] = useState<SavedProjectSummary[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [projectsError, setProjectsError] = useState<string | undefined>(undefined);
  const [storageInfo, setStorageInfo] = useState<StorageInfo | null>(null);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [saveError, setSaveError] = useState<string | undefined>(undefined);
  const [projectNameDraft, setProjectNameDraft] = useState("");
  const lastSavedSigRef = useRef<string | null>(null);
  const lastSavedHistCountRef = useRef<number>(0);
  const [autoSaveRetry, setAutoSaveRetry] = useState(0);
  const openProjectIdRef = useRef<string | undefined>(undefined);
  openProjectIdRef.current = agentState?.projectId;

  const inputSectionRef = useRef<HTMLElement | null>(null);
  const replySectionRef = useRef<HTMLDivElement | null>(null);
  const mobileSummaryRef = useRef<HTMLDivElement | null>(null);
  const resultsTopRef = useRef<HTMLDivElement | null>(null);
  const inFlightRef = useRef(false);
  const saveInFlightRef = useRef(false);
  const replyInFlightRef = useRef(false);
  const cooldownTimerRef = useRef<number | null>(null);
  const rateLimitTimerRef = useRef<number | null>(null);
  const rateLimitResolveRef = useRef<(() => void) | null>(null);

  const [guestUsage, setGuestUsage] = useState<{ used: number; limit: number; remaining: number }>({
    used: 0,
    limit: GUEST_ANALYSIS_LIMIT,
    remaining: GUEST_ANALYSIS_LIMIT,
  });
  const [guestModalOpen, setGuestModalOpen] = useState(false);
  const [guestModalReason, setGuestModalReason] = useState<GuestLimitModalReason>("limit");

  useEffect(() => subscribeAiCallCount(setAiCallCount), []);
  useEffect(() => subscribeGuestUsage(setGuestUsage), []);

  const refreshGuestUsage = useCallback(async () => {
    if (authMode !== "guest") return;
    try {
      const info = await fetchGuestUsage();
      if (!info.unlimited && typeof info.remaining === "number") {
        setGuestUsage({ used: info.used, limit: info.limit, remaining: info.remaining });
      }
    } catch {
      // Keep last known count on transient read failure; server still enforces the hard limit.
    }
  }, [authMode]);

  const refreshProjects = useCallback(async () => {
    if (authMode !== "user" && authMode !== "guest") return;
    setProjectsLoading(true);
    setProjectsError(undefined);
    try {
      const [list, info] = await Promise.all([
        listSavedProjects(),
        fetchStorageInfo().catch(() => null),
      ]);
      setSavedProjects(list);
      if (info) setStorageInfo(info);
    } catch (err) {
      setProjectsError(err instanceof Error ? err.message : "Could not load saved projects.");
    } finally {
      setProjectsLoading(false);
    }
  }, [authMode]);

  useEffect(() => {
    if (authMode === "user") {
      setGuestModalOpen(false);
      // Move any saved guest projects from this browser into the signed-in account, then refresh list.
      if (hasStoredWorkspaceKey()) {
        void claimGuestProjects()
          .catch(() => 0)
          .finally(() => {
            void refreshProjects();
          });
      } else {
        void refreshProjects();
      }
    } else if (authMode === "guest") {
      void refreshProjects();
      void refreshGuestUsage();
    }
  }, [authMode, refreshProjects, refreshGuestUsage]);

  // Auto-save ONLY after a project has been explicitly saved once; skip unchanged state or demo preview.
  useEffect(() => {
    if (isDemoPreview || !agentState || agentState.status !== "complete" || !agentState.projectId) return;
    const sig = computeProjectStateSignature(agentState);
    if (sig === lastSavedSigRef.current) return;

    const timer = window.setTimeout(async () => {
      if (saveInFlightRef.current) {
        // Another save is still running: try again shortly instead of dropping this change.
        setAutoSaveRetry((n) => n + 1);
        return;
      }
      saveInFlightRef.current = true;
      const allHist = agentState.historyEvents ?? [];
      const newEvents = allHist.slice(lastSavedHistCountRef.current);
      setSaveStatus("saving");
      setSaveError(undefined);
      try {
        await updateSavedProject(agentState.projectId!, {
          category: agentState.category ?? "website",
          readiness: agentState.readiness.score,
          state: agentState,
          historyEvents: newEvents.length > 0 ? newEvents : undefined,
        });
        // Ignore bookkeeping if the user has switched to another project meanwhile.
        if (openProjectIdRef.current === agentState.projectId) {
          lastSavedSigRef.current = sig;
          lastSavedHistCountRef.current = allHist.length;
          setSaveStatus("saved");
        }
        void refreshProjects();
      } catch (err) {
        setSaveStatus("error");
        setSaveError(err instanceof Error ? err.message : "Auto-save failed. Your changes remain on screen.");
      } finally {
        saveInFlightRef.current = false;
      }
    }, 900);

    return () => window.clearTimeout(timer);
  }, [agentState, refreshProjects, autoSaveRetry, isDemoPreview]);

  const hasUnsavedWork = useMemo(() => {
    if (isDemoPreview) return false;
    if (agentState?.status === "complete") {
      if (!agentState.projectId) return true;
      return computeProjectStateSignature(agentState) !== lastSavedSigRef.current;
    }
    return requestText.trim().length > 0;
  }, [isDemoPreview, agentState, requestText]);

  useEffect(() => {
    if (!hasUnsavedWork) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [hasUnsavedWork]);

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
    setMobileResultTab("requirements");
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

  const canShowJudgeDemo =
    requestText.trim() === "" ||
    (selectedSample?.id === "contradictory" &&
      requestText.trim() === selectedSample.text.trim());

  const isAnalyseBlocked =
    isAnalysing ||
    cooldownRemaining > 0 ||
    Boolean(rateLimitInfo && rateLimitInfo.remaining > 0);

  const openGuestLimitPopup = useCallback((reason: GuestLimitModalReason = "limit") => {
    setGuestModalReason(reason);
    setGuestModalOpen(true);
  }, []);

  const runAnalysisForText = async (
    textToRun: string,
    overrideCategory?: ProjectCategory,
    overrideSimulateFailure?: boolean,
  ) => {
    if (inFlightRef.current || isAnalysing) return;
    if (!textToRun.trim()) {
      setAnalysisError("Please paste or type a client request before analysing.");
      return;
    }
    if (textToRun.length > MAX_REQUEST_CHARS) {
      setAnalysisError(
        `This request is ${textToRun.length.toLocaleString()} characters (limit is ${MAX_REQUEST_CHARS.toLocaleString()}). Your full text is kept — shorten it slightly and retry.`,
      );
      return;
    }
    if (!overrideCategory && cooldownRemaining > 0) return;
    if (rateLimitInfo && rateLimitInfo.remaining > 0) return;

    if (isGuest && guestUsage.remaining <= 0) {
      openGuestLimitPopup("limit");
      return;
    }

    const effectiveSimulateFailure =
      overrideSimulateFailure !== undefined ? overrideSimulateFailure : simulateFailure;

    inFlightRef.current = true;
    setIsDemoPreview(false);
    savedWorkSnapshotRef.current = null;
    setIsAnalysing(true);
    setAnalysisError(undefined);
    setLiveSteps([]);
    setReplyError(undefined);
    setReplyComparison(null);
    setSelectedPointId(null);
    setMobileResultTab("questions");

    const callsBefore = getAiCallCount();
    try {
      const result = await runAnalysis(
        textToRun,
        { simulateFailure: effectiveSimulateFailure, category: overrideCategory },
        {
          onStep: (step) => {
            setLiveSteps((prev) => [...prev, step]);
          },
          onRateLimitWait: waitForRateLimitCountdown,
        },
      );

      setAgentState(result);
      if (result.status === "complete" && typeof window !== "undefined" && window.innerWidth < 640) {
        window.setTimeout(() => {
          mobileSummaryRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 80);
      }
      const madeLiveCall = getAiCallCount() > callsBefore;
      if (madeLiveCall && result.dataSource === "live") {
        startCooldown(LIVE_COOLDOWN_SECONDS);
      }
    } catch (err) {
      if (err instanceof GeminiServiceError && err.code === "GUEST_LIMIT") {
        setGuestUsage((prev) => ({ used: prev.limit, limit: prev.limit, remaining: 0 }));
        openGuestLimitPopup("limit");
        void refreshGuestUsage();
        return;
      }
      setAnalysisError(
        err instanceof Error
          ? err.message
          : "Analysis failed unexpectedly. Your brief text is still on screen — please retry.",
      );
    } finally {
      inFlightRef.current = false;
      setIsAnalysing(false);
    }
  };

  const handleUseSavedResult = async () => {
    if (!selectedSample?.savedExtraction || inFlightRef.current || isAnalysing) return;
    inFlightRef.current = true;
    setIsDemoPreview(false);
    savedWorkSnapshotRef.current = null;
    setIsAnalysing(true);
    setLiveSteps([]);
    setReplyError(undefined);
    setReplyComparison(null);
    setSelectedPointId(null);
    setMobileResultTab("questions");

    try {
      const result = await runAnalysisFromSavedExtraction(
        selectedSample.text,
        selectedSample.savedExtraction,
        {
          onStep: (step) => {
            setLiveSteps((prev) => [...prev, step]);
          },
        },
        selectedSample.projectCategory,
        selectedSample.savedConflicts,
      );
      setAgentState(result);
      if (result.status === "complete" && typeof window !== "undefined" && window.innerWidth < 640) {
        window.setTimeout(() => {
          mobileSummaryRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 80);
      }
      setSaveStatus("idle");
      lastSavedSigRef.current = null;
      lastSavedHistCountRef.current = 0;
    } finally {
      inFlightRef.current = false;
      setIsAnalysing(false);
    }
  };

  const handleSaveProject = async () => {
    if (isDemoPreview || !agentState || agentState.status !== "complete" || saveInFlightRef.current) return;
    const category = agentState.category ?? "website";
    const trimmedDraft = projectNameDraft.trim().slice(0, MAX_PROJECT_NAME_LENGTH);
    if (agentState.projectId && !trimmedDraft) {
      return;
    }
    const fallbackName = `${CATEGORY_LABELS[category]}: ${agentState.originalText.slice(0, 42).trim()}`.slice(
      0,
      MAX_PROJECT_NAME_LENGTH,
    );
    const name = (trimmedDraft || agentState.projectName || fallbackName).slice(0, MAX_PROJECT_NAME_LENGTH);
    saveInFlightRef.current = true;
    setSaveStatus("saving");
    setSaveError(undefined);
    try {
      if (agentState.projectId) {
        const allHist = agentState.historyEvents ?? [];
        const newEvents = allHist.slice(lastSavedHistCountRef.current);
        await updateSavedProject(agentState.projectId, {
          name,
          category,
          readiness: agentState.readiness.score,
          state: { ...agentState, projectName: name },
          historyEvents: newEvents.length > 0 ? newEvents : undefined,
        });
        const sig = computeProjectStateSignature({ ...agentState, projectName: name });
        lastSavedSigRef.current = sig;
        lastSavedHistCountRef.current = allHist.length;
        setAgentState((prev) => (prev ? { ...prev, projectName: name } : prev));
        setProjectNameDraft(name);
      } else {
        const created = await createSavedProject({
          name,
          category,
          readiness: agentState.readiness.score,
          state: { ...agentState, projectName: name },
          historyEvents: [
            ...(agentState.historyEvents ?? []),
            {
              eventType: "project_saved",
              newValue: name,
              sourceLabel: "Workspace",
              createdAt: new Date().toISOString(),
            },
          ],
        });
        const savedState: AgentState = {
          ...agentState,
          projectId: created.id,
          projectName: created.name,
        };
        setAgentState(savedState);
        setProjectNameDraft(created.name);
        lastSavedSigRef.current = computeProjectStateSignature(savedState);
        lastSavedHistCountRef.current = (savedState.historyEvents ?? []).length;
      }
      setSaveStatus("saved");
      await refreshProjects();
    } catch {
      setSaveStatus("error");
      setSaveError("Could not save. Try again.");
    } finally {
      saveInFlightRef.current = false;
    }
  };

  const handleOpenSavedProject = async (id: string) => {
    setProjectsError(undefined);
    try {
      // Save pending edits on the current project before replacing it.
      if (agentState?.projectId && computeProjectStateSignature(agentState) !== lastSavedSigRef.current) {
        const pending = (agentState.historyEvents ?? []).slice(lastSavedHistCountRef.current);
        await updateSavedProject(agentState.projectId, {
          category: agentState.category ?? "website",
          readiness: agentState.readiness.score,
          state: agentState,
          historyEvents: pending.length > 0 ? pending : undefined,
        });
      }
      const [record, history] = await Promise.all([
        fetchSavedProject(id),
        fetchProjectHistory(id),
      ]);
      const saved = record.state;
      if (!Array.isArray(saved?.points) || !Array.isArray(saved?.decisions) || !saved?.readiness) {
        throw new Error("This saved project is incomplete or damaged and cannot be opened.");
      }
      const restored: AgentState = {
        ...record.state,
        category: record.category,
        projectId: record.id,
        projectName: record.name,
        historyEvents: history.length > 0 ? history : (record.state.historyEvents ?? []),
      };
      setSimulateFailure(false);
      setIsDemoPreview(false);
      savedWorkSnapshotRef.current = null;
      setRequestText(restored.originalText || "");
      setSelectedSampleId("");
      setReplyComparison(null);
      setAgentState(restored);
      setProjectNameDraft(record.name);
      lastSavedSigRef.current = computeProjectStateSignature(restored);
      lastSavedHistCountRef.current = (restored.historyEvents ?? []).length;
      setSaveStatus("saved");
      setMobileResultTab("questions");
      setActiveTab("analyse");
    } catch (err) {
      setProjectsError(err instanceof Error ? err.message : "Failed to open project.");
    }
  };

  const handleResolveIssue = (
    issueId: string,
    action: IssueResolution["choice"],
    customValue?: string,
  ) => {
    setAgentState((prev) => (prev ? resolveProjectIssue(prev, issueId, action, customValue) : prev));
  };

  const handleAnalyse = async () => {
    await runAnalysisForText(requestText);
  };

  const handleTurnOffDemoAndRetry = async () => {
    setSimulateFailure(false);
    if (requestText.trim()) {
      await runAnalysisForText(requestText, undefined, false);
    }
  };

  const handleRetryPartial = async () => {
    if (!agentState || inFlightRef.current || isAnalysing) return;
    if (!agentState.failedChunks || agentState.failedChunks.length === 0) {
      await runAnalysisForText(agentState.originalText || requestText, agentState.category);
      return;
    }
    inFlightRef.current = true;
    setIsAnalysing(true);
    setAnalysisError(undefined);
    try {
      const { nextState, error } = await retryFailedChunks(agentState, { simulateFailure });
      setAgentState(nextState);
      if (error) {
        setAnalysisError(error);
      }
    } catch (err) {
      if (err instanceof GeminiServiceError && err.code === "GUEST_LIMIT") {
        setGuestUsage((prev) => ({ used: prev.limit, limit: prev.limit, remaining: 0 }));
        openGuestLimitPopup("limit");
        void refreshGuestUsage();
        return;
      }
      setAnalysisError(err instanceof Error ? err.message : "Could not retry remaining sections.");
    } finally {
      inFlightRef.current = false;
      setIsAnalysing(false);
    }
  };

  const handleSelectCategory = async (category: ProjectCategory) => {
    const sourceText = agentState?.originalText || requestText;
    if (!sourceText.trim()) return;
    await runAnalysisForText(sourceText, category);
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

  const handleSeeFullDemo = async () => {
    if (loadingJudgeDemo || isAnalysing) return;
    setLoadingJudgeDemo(true);
    setAnalysisError(undefined);
    try {
      const demo = await buildJudgeDemo();
      if (!isDemoPreview) {
        savedWorkSnapshotRef.current = {
          requestText,
          selectedSampleId,
          agentState,
          replyComparison,
          projectNameDraft,
          saveStatus,
          saveError,
          lastSavedSig: lastSavedSigRef.current,
          lastSavedHistCount: lastSavedHistCountRef.current,
          liveSteps,
          batchApproveUndo,
        };
      }
      setIsDemoPreview(true);
      setRequestText(demo.state.originalText);
      setSelectedSampleId(demo.sampleId);
      setAgentState(demo.state);
      setReplyComparison(demo.replyComparison);
      setReplyError(undefined);
      setSelectedPointId(null);
      setBatchApproveUndo(null);
      setSaveStatus("idle");
      setSaveError(undefined);
      setProjectNameDraft("");
      lastSavedSigRef.current = null;
      lastSavedHistCountRef.current = 0;
      setMobileResultTab("conflicts");
      window.requestAnimationFrame(() => {
        resultsTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    } catch (err) {
      setAnalysisError(err instanceof Error ? err.message : "Could not load demo preview.");
    } finally {
      setLoadingJudgeDemo(false);
    }
  };

  const handleExitJudgeDemo = () => {
    const snap = savedWorkSnapshotRef.current;
    savedWorkSnapshotRef.current = null;
    setIsDemoPreview(false);
    if (snap) {
      setRequestText(snap.requestText);
      setSelectedSampleId(snap.selectedSampleId);
      setAgentState(snap.agentState);
      setReplyComparison(snap.replyComparison);
      setProjectNameDraft(snap.projectNameDraft);
      setSaveStatus(snap.saveStatus);
      setSaveError(snap.saveError);
      lastSavedSigRef.current = snap.lastSavedSig;
      lastSavedHistCountRef.current = snap.lastSavedHistCount;
      setLiveSteps(snap.liveSteps);
      setBatchApproveUndo(snap.batchApproveUndo);
    } else {
      setAgentState(null);
      setReplyComparison(null);
    }
    setReplyError(undefined);
    setSelectedPointId(null);
    setMobileResultTab("questions");
  };

  const handleClearSession = () => {
    if (rateLimitTimerRef.current !== null) {
      window.clearInterval(rateLimitTimerRef.current);
      rateLimitTimerRef.current = null;
    }
    rateLimitResolveRef.current?.();
    rateLimitResolveRef.current = null;
    setRateLimitInfo(null);
    setSimulateFailure(false);
    setIsDemoPreview(false);
    savedWorkSnapshotRef.current = null;
    setClearConfirmOpen(false);
    setRequestText("");
    setSelectedSampleId("");
    setAgentState(null);
    setLiveSteps([]);
    setReplyError(undefined);
    setReplyComparison(null);
    setSelectedPointId(null);
    setHoveredGroup(null);
    setBatchApproveUndo(null);
    setMobileResultTab("questions");
    setPulseKey(0);
    setIsAnalysing(false);
    setAnalysisError(undefined);
    setIsUpdatingReply(false);
    setSaveStatus("idle");
    setSaveError(undefined);
    setProjectNameDraft("");
    lastSavedSigRef.current = null;
    lastSavedHistCountRef.current = 0;
    inFlightRef.current = false;
    saveInFlightRef.current = false;
    replyInFlightRef.current = false;
  };

  // Clear in-memory project state and analysis cache on sign-out, account switch, or leaving guest mode.
  // When upgrading directly from guest -> signed-in account, keep the current request text and results on screen.
  useEffect(() => {
    return registerBoundaryListener(({ prev, next }) => {
      if (prev === "guest" && next.startsWith("user:")) {
        setGuestModalOpen(false);
        return;
      }
      clearAnalysisCache();
      setSimulateFailure(false);
      setRequestText("");
      setSelectedSampleId("");
      setAgentState(null);
      setLiveSteps([]);
      setReplyError(undefined);
      setReplyComparison(null);
      setSelectedPointId(null);
      setHoveredGroup(null);
      setPulseKey(0);
      setIsAnalysing(false);
      setAnalysisError(undefined);
      setIsUpdatingReply(false);
      setSavedProjects([]);
      setProjectsError(undefined);
      setSaveStatus("idle");
      setSaveError(undefined);
      setProjectNameDraft("");
      setActiveTab("analyse");
      setGuestModalOpen(false);
      lastSavedSigRef.current = null;
      lastSavedHistCountRef.current = 0;
      inFlightRef.current = false;
      saveInFlightRef.current = false;
      replyInFlightRef.current = false;
    });
  }, [registerBoundaryListener]);

  const handleLoadDemoProject = async () => {
    const bakery = SAMPLE_REQUESTS.find((s) => s.id === "bakery");
    if (!bakery?.savedExtraction) return;
    setProjectsError(undefined);
    try {
      const baseState = await runAnalysisFromSavedExtraction(
        bakery.text,
        bakery.savedExtraction,
        {},
        "website",
      );
      const replyText = "Budget is around 15,000 rupees and store pickup is enough.";
      const withReply = applyReplyExtraction(
        baseState,
        replyText,
        {
          decisions: [
            {
              checklistId: "budget",
              subField: "budget",
              value: "Around 15,000 rupees",
              state: "confirmed",
              quote: "around 15,000 rupees",
            },
            {
              checklistId: "order_fulfilment_payment",
              subField: "order_fulfilment",
              value: "Store pickup",
              state: "confirmed",
              quote: "store pickup is enough",
            },
          ],
        },
        1,
      );
      const demoName = "Demo Bakery Website";
      const created = await createSavedProject({
        name: demoName,
        category: "website",
        readiness: withReply.readiness.score,
        state: withReply,
        historyEvents: [
          {
            eventType: "project_saved",
            newValue: demoName,
            sourceLabel: "Guest demo",
            createdAt: new Date().toISOString(),
          },
          ...(withReply.historyEvents ?? []),
        ],
      });
      const hydrated: AgentState = {
        ...withReply,
        projectId: created.id,
        projectName: created.name,
      };
      setRequestText(hydrated.originalText);
      setSelectedSampleId("bakery");
      setAgentState(hydrated);
      setProjectNameDraft(created.name);
      lastSavedSigRef.current = computeProjectStateSignature(hydrated);
      lastSavedHistCountRef.current = (hydrated.historyEvents ?? []).length;
      setSaveStatus("saved");
      setActiveTab("analyse");
      await refreshProjects();
    } catch (err) {
      setProjectsError(err instanceof Error ? err.message : "Could not load demo project.");
    }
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

  const handleApproveAllVerified = (pointIds: string[]) => {
    if (!agentState) return;
    const targetSet = new Set(pointIds);
    const blockedIds = getOpenContradictionChecklistIds(agentState.issues ?? []);
    const snapshot: Array<{ id: string; prevStatus: ReviewStatus }> = [];
    for (const p of agentState.points) {
      const eligible =
        targetSet.has(p.id) &&
        (p.kind === "requirement" || p.kind === "context_fact") &&
        p.quoteVerified &&
        !(p.checklistId && blockedIds.has(p.checklistId)) &&
        p.reviewStatus === "pending";
      if (eligible) {
        snapshot.push({ id: p.id, prevStatus: p.reviewStatus });
      }
    }
    if (snapshot.length === 0) return;
    const approveIds = new Set(snapshot.map((item) => item.id));
    setBatchApproveUndo(snapshot);
    setAgentState((prev) => {
      if (!prev) return prev;
      const nextPoints = prev.points.map((p) =>
        approveIds.has(p.id) ? { ...p, reviewStatus: "approved" as ReviewStatus } : p,
      );
      return recalculateState(prev, { points: nextPoints });
    });
  };

  const handleUndoApproveAll = () => {
    if (!batchApproveUndo || batchApproveUndo.length === 0) return;
    const restoreMap = new Map(batchApproveUndo.map((item) => [item.id, item.prevStatus]));
    setAgentState((prev) => {
      if (!prev) return prev;
      const nextPoints = prev.points.map((p) => {
        const prevStatus = restoreMap.get(p.id);
        return prevStatus ? { ...p, reviewStatus: prevStatus } : p;
      });
      return recalculateState(prev, { points: nextPoints });
    });
    setBatchApproveUndo(null);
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

  const handleDownloadActiveBackup = useCallback(async () => {
    if (!agentState?.projectId || downloadingBackup) return;
    setDownloadingBackup(true);
    try {
      const history = await fetchProjectHistory(agentState.projectId).catch(
        () => agentState.historyEvents ?? [],
      );
      const summary: SavedProjectSummary = {
        id: agentState.projectId,
        name: agentState.projectName || "BriefReady Project",
        category: agentState.category ?? "website",
        readiness: agentState.readiness.score,
        schemaVersion: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      const payload = buildBackupPayload([{ summary, state: agentState, history }]);
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `briefready-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } finally {
      setDownloadingBackup(false);
    }
  }, [agentState, downloadingBackup]);

  const handleJumpToReply = useCallback(() => {
    setMobileResultTab("questions");
    window.requestAnimationFrame(() => {
      replySectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }, []);

  const handleUpdateDecisionReview = (checklistId: ChecklistId, status: ReviewStatus) => {
    setAgentState((prev) => {
      if (!prev) return prev;
      const action = status === "approved" ? "approve" : status === "rejected" ? "reject" : "reset";
      return updateChecklistDecision(prev, checklistId, { action }).nextState;
    });
  };

  const handleEditDecisionNote = (
    checklistId: ChecklistId,
    newText: string,
    evidenceQuote?: string,
  ) => {
    setAgentState((prev) => {
      if (!prev) return prev;
      return updateChecklistDecision(prev, checklistId, {
        action: "edit",
        value: newText,
        evidenceQuote,
      }).nextState;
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

  const handleDownloadPdf = useCallback((): string => {
    if (!agentState || agentState.status !== "complete") {
      return "Run an analysis first to export the project brief.";
    }
    return exportBriefAsPdf(agentState).message;
  }, [agentState]);

  const handleSubmitReply = async (replyText: string): Promise<boolean> => {
    if (
      !agentState ||
      replyInFlightRef.current ||
      isUpdatingReply ||
      (rateLimitInfo && rateLimitInfo.remaining > 0)
    ) {
      return false;
    }
    const beforeSnapshot = agentState;
    replyInFlightRef.current = true;
    setIsUpdatingReply(true);
    setReplyError(undefined);

    try {
      const { nextState, error, rateLimitRetryAfterSeconds } = await updateFromReply(
        beforeSnapshot,
        replyText,
        { simulateFailure },
      );

      setAgentState(nextState);
      if (error) {
        setReplyError(error);
        setReplyComparison(null);
      } else if (nextState.replies.length > beforeSnapshot.replies.length) {
        setReplyComparison(computeReplyComparison(beforeSnapshot, nextState));
      }
      if (rateLimitRetryAfterSeconds && rateLimitRetryAfterSeconds > 0) {
        void waitForRateLimitCountdown(
          rateLimitRetryAfterSeconds,
          error || "API rate limit reached (429).",
        );
      }
      return !error;
    } catch (err) {
      setReplyComparison(null);
      setReplyError(
        err instanceof Error
          ? err.message
          : "Could not process the client reply. Your draft has been kept — please retry.",
      );
      return false;
    } finally {
      replyInFlightRef.current = false;
      setIsUpdatingReply(false);
    }
  };

  // Derive real 3D robot mood from actual user/agent state (never faked!)
  const robotMood: RobotMood = useMemo(() => {
    if (isAnalysing || isUpdatingReply) return "scanning";
    if (hoveredGroup === "missing") return "pointing";
    if (hoveredGroup === "unclear") return "thinking";
    if (hoveredGroup === "confirmed") return "happy";
    if (agentState?.status === "complete") {
      const missingCount = agentState.decisions.filter((d) => d.state === "missing").length;
      const unclearCount = agentState.points.filter(
        (p) =>
          p.kind === "unclear" &&
          p.reviewStatus !== "rejected" &&
          !isUnclearPointResolved(p, agentState.decisions).resolved,
      ).length;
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

  if (authMode === "loading") {
    return (
      <div className="relative min-h-screen flex flex-col items-center justify-center bg-[#030817] text-[#F4F7FF]">
        <AmbientBackdrop />
        <div className="relative z-10 flex flex-col items-center gap-3">
          <Loader2 className="h-7 w-7 animate-spin text-[#00F5D4]" aria-hidden="true" />
          <p className="text-sm text-[#B8C4E0]">Loading BriefReady…</p>
        </div>
      </div>
    );
  }

  if (authMode === "login") {
    return <LoginPage />;
  }

  const userLabel = user?.displayName?.trim() || user?.email || null;

  return (
    <>
      <div className="briefready-canvas no-print relative min-h-screen flex flex-col text-[#F6F9FF]">
        <AmbientBackdrop />

        <div className="relative z-10 flex min-h-screen flex-col">
        <Header
          activeTab={activeTab}
          onTabChange={setActiveTab}
          onClearSession={() => setClearConfirmOpen(true)}
          hasSession={hasSession}
          isGuest={isGuest}
          userLabel={userLabel}
          onSignOut={() => void signOutUser()}
          onBackToLogin={leaveGuestMode}
        />

        <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {activeTab === "analyse" && (
            <div className="space-y-8 min-w-0">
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
                        onChange={(e) => {
                          setRequestText(e.target.value);
                          if (analysisError) setAnalysisError(undefined);
                        }}
                        placeholder="Paste the client's message here (e.g. I own a bakery and need a modern website...)"
                        rows={5}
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
                        <span
                          className={`text-xs tabular-nums ${
                            requestText.length > MAX_REQUEST_CHARS
                              ? "text-[#FB7185] font-semibold"
                              : "text-[#94A8CE]"
                          }`}
                        >
                          {requestText.length.toLocaleString()} / {MAX_REQUEST_CHARS.toLocaleString()} characters
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5">
                        {isGuest && (
                          <span
                            role="status"
                            aria-live="polite"
                            className={`text-xs font-medium tabular-nums whitespace-nowrap ${
                              guestUsage.remaining <= 0
                                ? "text-[#FDA4AF]"
                                : guestUsage.remaining === 1
                                  ? "text-[#FDE68A]"
                                  : "text-[#7CFFE9]"
                            }`}
                          >
                            Free analyses left: {guestUsage.remaining} of {guestUsage.limit}
                          </span>
                        )}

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

                        {simulateFailure && (
                          <span
                            role="status"
                            className="inline-flex items-center gap-1.5 rounded-full border border-[#FBBF24]/70 bg-[#FBBF24]/20 px-3 py-1 text-[11px] font-bold tracking-wider uppercase text-[#FEF08A] whitespace-nowrap shrink-0"
                          >
                            <AlertTriangle className="h-3.5 w-3.5 text-[#FBBF24]" aria-hidden="true" />
                            DEMO MODE ON
                          </span>
                        )}

                        {canShowJudgeDemo && (
                          <button
                            type="button"
                            onClick={() => void handleSeeFullDemo()}
                            disabled={loadingJudgeDemo || isAnalysing}
                            className="cta-ghost inline-flex items-center justify-center gap-2 rounded-full px-4 py-2.5 text-xs sm:text-sm font-medium disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {loadingJudgeDemo ? (
                              <Loader2 className="h-4 w-4 animate-spin text-[#00F5D4]" aria-hidden="true" />
                            ) : (
                              <Sparkles className="h-4 w-4 text-[#00F5D4]" aria-hidden="true" />
                            )}
                            See full demo (no AI call)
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
                      Privacy note: Request text is sent to Google&apos;s Gemini API for analysis. BriefReady does not save a project until you choose Save Project. Saved projects are stored in SQLite; export a backup to preserve your work.
                    </p>
                  </div>

                  {/* Right: Live 3D Robot Companion + Live Agentic Activity Indicator */}
                  <div className="lg:col-span-4 flex flex-col items-center gap-3 border-t lg:border-t-0 lg:border-l border-white/10 pt-5 lg:pt-0 lg:pl-6">
                    <Suspense
                      fallback={
                        <div
                          aria-hidden="true"
                          className="h-32 w-32 rounded-2xl bg-[#07142D]/50 animate-pulse"
                        />
                      }
                    >
                      <RobotMascot3D
                        mood={robotMood}
                        size="compact"
                        statusLabel={robotStatusLabel}
                      />
                    </Suspense>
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

              {/* Analysis error banner (preserves request text and any existing results on screen) */}
              {!isAnalysing && analysisError && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#F43F5E]/60 bg-[#F43F5E]/15 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-[#FECDD3] animate-card-in"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <AlertTriangle className="mt-0.5 h-4 w-4 text-[#FB7185] shrink-0" aria-hidden="true" />
                    <span className="break-words">{analysisError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleAnalyse()}
                    disabled={isAnalyseBlocked}
                    className="rounded-full border border-[#F43F5E]/50 bg-[#F43F5E]/20 px-3.5 py-1 text-xs font-medium text-white hover:bg-[#F43F5E]/30 disabled:opacity-45 cursor-pointer shrink-0"
                  >
                    Retry
                  </button>
                </div>
              )}

              {/* Live 429 rate-limit countdown banner */}
              {rateLimitInfo && rateLimitInfo.remaining > 0 && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#F43F5E]/60 bg-[#F43F5E]/15 px-4 py-3 flex items-start gap-2.5 text-sm text-[#FECDD3] animate-card-in shadow-[0_0_24px_rgba(244,63,94,0.18)]"
                >
                  <Clock className="mt-0.5 h-4 w-4 text-[#FB7185] shrink-0" aria-hidden="true" />
                  <div>
                    <span className="font-semibold">
                      Rate limit reached. Waiting {rateLimitInfo.remaining}s before falling back to limited rule-based results.
                    </span>
                    <span className="block text-xs mt-0.5 text-[#FDA4AF] tabular-nums">
                      Analyse is disabled until the countdown ends.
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
              {agentState?.fallbackMode && (() => {
                const isDemoFallback = isSimulatedFallbackReason(agentState.fallbackReason);
                return (
                  <div
                    role="alert"
                    className="rounded-xl border border-[#FBBF24]/55 bg-[#FBBF24]/12 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-[#FEF08A] animate-card-in shadow-[0_0_24px_rgba(245,158,11,0.14)]"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <AlertTriangle className="mt-0.5 h-4 w-4 text-[#FBBF24] shrink-0" aria-hidden="true" />
                      <div className="min-w-0">
                        {isDemoFallback ? (
                          <>
                            <span className="font-semibold">
                              {DEMO_MODE_FALLBACK_REASON}
                            </span>
                            <span className="block text-xs mt-0.5 text-[#FDE68A]/85">
                              Limited rule-based mode is active. No AI call was made and no free analysis was used.
                            </span>
                          </>
                        ) : (
                          <span className="font-semibold">
                            Live AI is unavailable. Showing limited rule-based results.
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {!isDemoFallback && hasSavedResultForCurrentText && (
                        <button
                          type="button"
                          onClick={() => void handleUseSavedResult()}
                          disabled={isAnalysing}
                          className="rounded-full border border-[#00F5D4]/60 bg-[#00F5D4]/15 px-3.5 py-1.5 text-xs font-medium text-[#CCFBF1] hover:bg-[#00F5D4]/25 disabled:opacity-45 cursor-pointer"
                        >
                          Use saved result
                        </button>
                      )}
                      {isDemoFallback ? (
                        <button
                          type="button"
                          onClick={() => void handleTurnOffDemoAndRetry()}
                          disabled={isAnalysing || !requestText.trim()}
                          className="rounded-full border border-[#FBBF24]/60 bg-[#FBBF24]/20 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#FBBF24]/30 disabled:opacity-45 cursor-pointer"
                        >
                          Turn off demo mode and retry
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleAnalyse()}
                          disabled={isAnalyseBlocked}
                          className="rounded-full border border-[#FBBF24]/60 bg-[#FBBF24]/20 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#FBBF24]/30 disabled:opacity-45 cursor-pointer"
                        >
                          Retry
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Partial result banner (preserves verified points obtained so far) */}
              {!isAnalysing && agentState?.partialResult && !agentState.fallbackMode && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#FBBF24]/55 bg-[#FBBF24]/12 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-[#FEF08A] animate-card-in"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <AlertTriangle className="mt-0.5 h-4 w-4 text-[#FBBF24] shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <span className="font-semibold">
                        Partial result: some parts of the request could not be analysed
                      </span>
                      {agentState.partialWarning && (
                        <span className="block text-xs mt-0.5 text-[#FDE68A]/85">
                          {agentState.partialWarning}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRetryPartial()}
                    disabled={isAnalysing}
                    className="rounded-full border border-[#FBBF24]/60 bg-[#FBBF24]/20 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#FBBF24]/30 disabled:opacity-45 cursor-pointer shrink-0"
                  >
                    Try again
                  </button>
                </div>
              )}

              {/* Loading state with live steps */}
              {isAnalysing && (
                <div className="space-y-4">
                  {requestText.trim().length > LONG_REQUEST_NOTICE_CHARS && (
                    <div
                      role="status"
                      className="rounded-xl border border-[#38BDF8]/45 bg-[#38BDF8]/10 px-4 py-2.5 flex items-center gap-2 text-xs sm:text-sm text-[#E0F2FE]"
                    >
                      <Clock className="h-4 w-4 text-[#38BDF8] shrink-0" aria-hidden="true" />
                      <span>Analysing a longer request, this can take up to a minute</span>
                    </div>
                  )}
                  {liveSteps.length > 0 && <AgentStepsPanel steps={liveSteps} totalElapsedMs={0} />}
                  <AnalysisSkeleton />
                </div>
              )}

              {/* Ambiguous project type — ask user to choose category */}
              {!isAnalysing && agentState?.status === "ambiguous" && (
                <div className="glass-panel rounded-2xl p-6 space-y-4 animate-card-in">
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="mt-0.5 h-5 w-5 text-[#38BDF8] shrink-0" aria-hidden="true" />
                    <div className="space-y-1.5">
                      <h2 className="text-base font-semibold text-white">
                        What kind of project is this?
                      </h2>
                      <p className="text-sm font-light text-[#C2CEE8]">
                        {agentState.detectionReason || agentState.unsupportedMessage}
                      </p>
                      {agentState.detectionSignals && agentState.detectionSignals.length > 0 && (
                        <p className="text-xs text-[#94A8CE]">
                          Hints noticed: {agentState.detectionSignals.join("; ")}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    {(["website", "mobile_app", "ecommerce"] as ProjectCategory[]).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => void handleSelectCategory(cat)}
                        className="cta-ghost inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-xs sm:text-sm font-medium cursor-pointer hover:border-[#00F5D4]/70"
                      >
                        {CATEGORY_LABELS[cat]}
                        <ArrowRight className="h-3.5 w-3.5 text-[#00F5D4]" aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                  <AgentStepsPanel steps={agentState.steps} totalElapsedMs={agentState.totalElapsedMs} />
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
                        Supported project types: Website, Mobile App, and E-commerce. Include clear terms or pick a sample above.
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

              {/* Non-destructive Demo Preview banner */}
              {!isAnalysing && isDemoPreview && agentState?.status === "complete" && (
                <div
                  ref={resultsTopRef}
                  role="status"
                  className="rounded-xl border border-[#00F5D4]/55 bg-[#00F5D4]/12 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-[#CCFBF1] animate-card-in scroll-mt-24"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Sparkles className="mt-0.5 h-4 w-4 text-[#00F5D4] shrink-0" aria-hidden="true" />
                    <div>
                      <span className="font-semibold text-white">
                        Demo preview &mdash; using saved data, no AI call
                      </span>
                      <span className="block text-xs text-[#9EEFE2] mt-0.5">
                        Shows an open &amp; resolved conflict, a client reply with Before vs After, and decision history. Your own work is untouched and will not be overwritten.
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleExitJudgeDemo}
                    className="rounded-full border border-[#00F5D4]/60 bg-[#050C1E]/85 px-4 py-1.5 text-xs font-medium text-[#5EFCE0] hover:bg-[#00F5D4]/20 cursor-pointer shrink-0"
                  >
                    {savedWorkSnapshotRef.current?.agentState || savedWorkSnapshotRef.current?.requestText
                      ? "Exit demo & restore my work"
                      : "Exit demo"}
                  </button>
                </div>
              )}

              {/* Detected category indicator + Change control */}
              {!isAnalysing && agentState?.status === "complete" && (
                <div
                  ref={!isDemoPreview ? resultsTopRef : undefined}
                  className="glass-panel rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 animate-card-in scroll-mt-24"
                >
                  <div className="flex flex-wrap items-center gap-2.5 text-xs sm:text-sm">
                    <span className="font-semibold text-white">
                      Category: {CATEGORY_LABELS[agentState.category ?? "website"]}
                    </span>
                    {agentState.detectionConfidence && (
                      <span className="text-xs text-[#94A8CE]">
                        ({agentState.detectionConfidence} confidence)
                      </span>
                    )}
                    {agentState.detectionSignals && agentState.detectionSignals.length > 0 && (
                      <span className="text-xs text-[#B8C4E0]">
                        &middot; {agentState.detectionSignals.slice(0, 2).join("; ")}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <label htmlFor="change-category-select" className="text-[#94A8CE]">
                      Change
                    </label>
                    <select
                      id="change-category-select"
                      value={agentState.category ?? "website"}
                      onChange={(e) => void handleSelectCategory(e.target.value as ProjectCategory)}
                      className="rounded-full border border-white/15 bg-[#050C1E] px-3 py-1 text-xs font-medium text-white hover:border-[#00F5D4]/60 cursor-pointer"
                    >
                      <option value="website">Website</option>
                      <option value="mobile_app">Mobile App</option>
                      <option value="ecommerce">E-commerce</option>
                    </select>

                    <span className="hidden sm:inline-block h-4 w-px bg-white/15 mx-1" aria-hidden="true" />

                    {isDemoPreview ? (
                      <span className="text-[11px] text-[#7CFFE9] font-medium">
                        Saving disabled in demo preview
                      </span>
                    ) : (() => {
                      const nameVisual = getProjectNameSaveState({
                        draft: projectNameDraft,
                        storedName: agentState.projectName,
                        saveStatus,
                        hasProjectId: Boolean(agentState.projectId),
                      });
                      return (
                        <>
                          <input
                            type="text"
                            maxLength={MAX_PROJECT_NAME_LENGTH}
                            value={projectNameDraft}
                            onChange={(e) => {
                              setProjectNameDraft(e.target.value.slice(0, MAX_PROJECT_NAME_LENGTH));
                              if (saveStatus === "error") {
                                setSaveStatus("idle");
                                setSaveError(undefined);
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                if (!nameVisual.disabled && nameVisual.isDirty) {
                                  void handleSaveProject();
                                }
                              } else if (e.key === "Escape") {
                                e.preventDefault();
                                setProjectNameDraft(agentState.projectName ?? "");
                                setSaveError(undefined);
                                if (saveStatus === "error" || (agentState.projectId && saveStatus === "idle")) {
                                  setSaveStatus(agentState.projectId ? "saved" : "idle");
                                }
                              }
                            }}
                            placeholder={agentState.projectName || "Project name..."}
                            aria-label="Project name"
                            className="rounded-full border border-white/15 bg-[#050C1E] px-3 py-1 text-xs text-white placeholder:text-[#6B7DA3] focus:border-[#00F5D4]/60 focus:outline-none w-44"
                          />
                          <button
                            type="button"
                            onClick={() => void handleSaveProject()}
                            disabled={nameVisual.disabled}
                            className="cta-mint inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-medium disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                          >
                            {saveStatus === "saving" ? (
                              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                            ) : nameVisual.showCheck ? (
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            ) : (
                              <Save className="h-3 w-3" aria-hidden="true" />
                            )}
                            {nameVisual.label}
                          </button>
                          {saveStatus === "error" && (
                            <div role="alert" className="inline-flex flex-wrap items-center gap-2 text-[11px] text-[#FDA4AF]">
                              <span className="font-semibold text-[#FB7185]">
                                {saveError || "Could not save. Try again."}
                              </span>
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </div>
                  {agentState.projectId && (
                    <div className="w-full border-t border-white/10 pt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#94A8CE]">
                      <span>Server storage may reset on redeploy — keep a JSON backup of your saved work.</span>
                      <button
                        type="button"
                        onClick={() => void handleDownloadActiveBackup()}
                        disabled={downloadingBackup}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#00F5D4]/40 bg-[#00F5D4]/10 px-3 py-1 text-xs font-medium text-[#CCFBF1] hover:border-[#00F5D4]/70 hover:bg-[#00F5D4]/20 disabled:opacity-50 cursor-pointer shrink-0"
                      >
                        {downloadingBackup ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Download className="h-3.5 w-3.5 text-[#00F5D4]" aria-hidden="true" />
                        )}
                        Download backup
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* One-line Next-step bar */}
              {!isAnalysing && agentState?.status === "complete" && (() => {
                const openConflicts = (agentState.issues ?? []).filter(
                  (i) => i.status === "open" && i.type === "contradiction",
                ).length;
                const pendingPoints = agentState.points.filter(
                  (p) =>
                    p.reviewStatus === "pending" &&
                    (p.kind !== "unclear" || !isUnclearPointResolved(p, agentState.decisions).resolved),
                ).length;
                const questionCount = agentState.questions.length;

                let label: string;
                let targetId: string;
                let mobileTab: "conflicts" | "requirements" | "questions" | "brief";
                if (openConflicts > 0) {
                  label = `Resolve ${openConflicts} ${openConflicts === 1 ? "conflict" : "conflicts"}`;
                  targetId = "section-conflicts";
                  mobileTab = "conflicts";
                } else if (pendingPoints > 0) {
                  label = `Review ${pendingPoints} ${pendingPoints === 1 ? "point" : "points"}`;
                  targetId = "section-points";
                  mobileTab = "requirements";
                } else if (questionCount > 0) {
                  label = `Send ${questionCount} ${questionCount === 1 ? "question" : "questions"}`;
                  targetId = "section-questions";
                  mobileTab = "questions";
                } else {
                  label = "Download brief";
                  targetId = "section-brief";
                  mobileTab = "brief";
                }

                return (
                  <button
                    type="button"
                    aria-label={`Next step: ${label}`}
                    onClick={() => {
                      setMobileResultTab(mobileTab);
                      window.requestAnimationFrame(() => {
                        document
                          .getElementById(targetId)
                          ?.scrollIntoView({ behavior: "smooth", block: "start" });
                      });
                    }}
                    className="w-full flex items-center justify-between gap-3 rounded-xl border border-[#00F5D4]/40 bg-[#06132B]/90 px-4 py-2.5 text-left text-xs sm:text-sm hover:border-[#00F5D4]/75 hover:bg-[#0A1E3F]/90 transition-colors cursor-pointer animate-card-in"
                  >
                    <span className="truncate">
                      <span className="text-[#94A8CE] font-medium mr-2">Next step:</span>
                      <span className="text-white font-semibold">{label}</span>
                    </span>
                    <ArrowRight className="h-4 w-4 text-[#00F5D4] shrink-0" aria-hidden="true" />
                  </button>
                );
              })()}

              {/* Mobile (<640px) post-analysis summary card */}
              {!isAnalysing && agentState?.status === "complete" && (() => {
                const openConflicts = (agentState.issues ?? []).filter(
                  (i) => i.status === "open" && i.type === "contradiction",
                ).length;
                const topQuestions = agentState.questions.slice(0, 3);
                return (
                  <section
                    ref={mobileSummaryRef}
                    aria-label="Mobile analysis summary"
                    className="sm:hidden glass-panel rounded-2xl p-4 space-y-3 scroll-mt-20 animate-card-in"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-[11px] uppercase tracking-wider text-[#94A8CE]">Readiness</p>
                        <p className="text-2xl font-bold text-[#00F5D4] tabular-nums">
                          {agentState.readiness.score}%
                        </p>
                        <p className="text-xs text-[#E2ECFF]">{agentState.readiness.verdict}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-[11px] uppercase tracking-wider text-[#94A8CE]">Open conflicts</p>
                        <p
                          className={`text-2xl font-bold tabular-nums ${
                            openConflicts > 0 ? "text-[#FB7185]" : "text-[#4ADE80]"
                          }`}
                        >
                          {openConflicts}
                        </p>
                      </div>
                    </div>
                    {topQuestions.length > 0 && (
                      <div className="border-t border-white/10 pt-2.5 space-y-1.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#94A8CE]">
                          Top {topQuestions.length} questions
                        </p>
                        <ol className="space-y-1.5 list-decimal list-inside text-xs text-[#E2ECFF]">
                          {topQuestions.map((q) => (
                            <li key={q.id} className="leading-snug">
                              {q.question}
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}
                  </section>
                );
              })()}

              {/* Mobile (<640px) four-tab navigation keeping all panels mounted so edits/approvals persist */}
              {!isAnalysing && agentState?.status === "complete" && (() => {
                const openConflictsCount = (agentState.issues ?? []).filter(
                  (i) => i.status === "open" && i.type === "contradiction",
                ).length;
                const tabs: Array<{
                  id: "questions" | "requirements" | "conflicts" | "brief";
                  label: string;
                  count?: number;
                }> = [
                  { id: "questions", label: "Questions", count: agentState.questions.length },
                  { id: "requirements", label: "Requirements", count: agentState.decisions.length },
                  { id: "conflicts", label: "Conflicts", count: openConflictsCount },
                  { id: "brief", label: "Brief" },
                ];
                return (
                  <div
                    role="tablist"
                    aria-label="Mobile analysis result tabs"
                    className="sm:hidden grid grid-cols-4 gap-1.5"
                  >
                    {tabs.map((tab) => {
                      const active = mobileResultTab === tab.id;
                      const isAlertConflict = tab.id === "conflicts" && openConflictsCount > 0;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setMobileResultTab(tab.id)}
                          className={`rounded-xl border px-1.5 py-2 text-[11px] font-semibold transition-colors flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                            active
                              ? "border-[#00F5D4]/70 bg-[#00F5D4]/15 text-[#CCFBF1]"
                              : "border-white/10 bg-[#050C1E]/80 text-[#94A8CE]"
                          }`}
                        >
                          <span>{tab.label}</span>
                          {typeof tab.count === "number" && (
                            <span
                              className={`text-[10px] tabular-nums ${
                                isAlertConflict
                                  ? "text-[#FB7185]"
                                  : active
                                    ? "text-[#00F5D4]"
                                    : "text-[#6B7DA3]"
                              }`}
                            >
                              {tab.count}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })()}

              {/* Full two-column workspace after analysis */}
              {!isAnalysing && agentState?.status === "complete" && (
                <>
                  <nav
                    aria-label="Jump to section"
                    className="flex flex-nowrap max-w-full min-w-0 overflow-x-auto sm:overflow-visible sm:flex-wrap sm:sticky sm:top-16 sm:z-20 items-center gap-2 rounded-xl sm:rounded-2xl border border-white/12 bg-[#060E24]/90 backdrop-blur-md px-3.5 py-2 shadow-lg whitespace-nowrap scrollbar-none"
                  >
                    {[
                      {
                        id: "section-conflicts",
                        label: "Conflicts",
                        count: (agentState.issues ?? []).filter((i) => i.status === "open").length,
                      },
                      { id: "section-points", label: "Points", count: agentState.points.length },
                      { id: "section-questions", label: "Questions", count: agentState.questions.length },
                      { id: "section-brief", label: "Brief", count: undefined },
                    ].map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          if (item.id === "section-conflicts") setMobileResultTab("conflicts");
                          else if (item.id === "section-points") setMobileResultTab("requirements");
                          else if (item.id === "section-questions") setMobileResultTab("questions");
                          else if (item.id === "section-brief") setMobileResultTab("brief");
                          window.requestAnimationFrame(() => {
                            window.requestAnimationFrame(() => {
                              document
                                .getElementById(item.id)
                                ?.scrollIntoView({ behavior: "smooth", block: "start" });
                            });
                          });
                        }}
                        className="cta-ghost rounded-full px-3 py-1 text-xs font-medium cursor-pointer shrink-0"
                      >
                        {item.label}
                        {typeof item.count === "number" && item.count > 0 ? ` (${item.count})` : ""}
                      </button>
                    ))}
                  </nav>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start min-w-0">
                  <div className={`lg:col-span-5 min-w-0 ${mobileResultTab === "requirements" ? "block" : "hidden sm:block"}`}>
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

                  <div className="lg:col-span-7 min-w-0 flex flex-col gap-6">
                    <div className={mobileResultTab === "requirements" ? "block" : "hidden sm:block"}>
                      <ReadinessCard state={agentState} />
                    </div>

                    <div
                      id="section-points"
                      className={`scroll-mt-44 sm:scroll-mt-28 ${mobileResultTab === "requirements" ? "block" : "hidden sm:block"}`}
                    >
                      <PointCardsSection
                        points={agentState.points}
                        decisions={agentState.decisions}
                        issues={agentState.issues}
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
                        onApproveAllVerified={handleApproveAllVerified}
                        onUndoApproveAll={handleUndoApproveAll}
                        undoApproveCount={batchApproveUndo?.length ?? 0}
                      />
                    </div>

                    <div className={mobileResultTab === "requirements" ? "block" : "hidden sm:block"}>
                      <AssumptionGuardPanel assumptions={agentState.assumptions} />
                    </div>

                    <div className={mobileResultTab === "requirements" ? "block" : "hidden sm:block"}>
                      <AgentStepsPanel
                        steps={agentState.steps}
                        totalElapsedMs={agentState.totalElapsedMs}
                      />
                    </div>

                    <div
                      id="section-brief"
                      className={`scroll-mt-44 sm:scroll-mt-28 ${mobileResultTab === "brief" ? "block" : "hidden sm:block"}`}
                    >
                      <BriefAndDeliverables
                        briefText={agentState.briefText}
                        briefEdited={agentState.briefEdited}
                        briefFields={agentState.briefFields}
                        changedFieldKeys={agentState.changedFieldKeys}
                        deliverables={agentState.deliverables}
                        onBriefChange={handleBriefChange}
                        onResetBrief={handleResetBrief}
                        onToggleDeliverable={handleToggleDeliverable}
                        onDownloadPdf={handleDownloadPdf}
                      />
                    </div>

                    <div
                      id="section-conflicts"
                      className={`scroll-mt-44 sm:scroll-mt-28 ${mobileResultTab === "conflicts" ? "block" : "hidden sm:block"}`}
                    >
                      <ConflictsPanel
                        issues={agentState.issues ?? []}
                        category={agentState.category ?? "website"}
                        conflictCheckNotice={agentState.conflictCheckNotice}
                        onResolveIssue={handleResolveIssue}
                      />
                    </div>

                    <div
                      id="section-questions"
                      className={`scroll-mt-44 sm:scroll-mt-28 ${mobileResultTab === "questions" ? "block" : "hidden sm:block"}`}
                    >
                      <RankedQuestionsPanel
                        questions={agentState.questions}
                        category={agentState.category ?? "website"}
                      />
                    </div>

                    <div
                      ref={replySectionRef}
                      className={`scroll-mt-24 ${mobileResultTab === "questions" ? "block" : "hidden sm:block"}`}
                    >
                      <ClientReplyPanel
                        replies={agentState.replies}
                        points={agentState.points}
                        selectedPointId={selectedPointId}
                        pulseKey={pulseKey}
                        onSelectPoint={handleSelectPoint}
                        latestChanges={agentState.latestChanges}
                        replyComparison={replyComparison}
                        issues={agentState.issues ?? []}
                        isUpdating={isUpdatingReply}
                        errorMessage={replyError}
                        onSubmitReply={handleSubmitReply}
                      />
                    </div>

                    <div className={mobileResultTab === "conflicts" ? "block" : "hidden sm:block"}>
                      <DecisionHistoryPanel
                        events={agentState.historyEvents ?? []}
                        category={agentState.category ?? "website"}
                      />
                    </div>
                  </div>
                </div>
                </>
              )}
            </div>
          )}

          {activeTab === "projects" && (
            <Suspense
              fallback={
                <div className="glass-panel rounded-2xl p-8 flex items-center justify-center gap-2 text-sm text-[#94A8CE]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#00F5D4]" aria-hidden="true" />
                  Loading My Projects…
                </div>
              }
            >
              <MyProjectsPanel
                projects={savedProjects}
                activeProjectId={agentState?.projectId}
                storageInfo={storageInfo}
                loading={projectsLoading}
                error={projectsError}
                isGuest={isGuest}
                onLoadDemoProject={handleLoadDemoProject}
                onRefresh={refreshProjects}
                onOpenProject={handleOpenSavedProject}
                onRenamedActive={(id, newName) => {
                  setAgentState((prev) => {
                    if (!prev || prev.projectId !== id) return prev;
                    const next = { ...prev, projectName: newName };
                    lastSavedSigRef.current = computeProjectStateSignature(next);
                    return next;
                  });
                  setProjectNameDraft(newName);
                  setSaveStatus("saved");
                }}
                onDeletedActive={() => {
                  setAgentState((prev) =>
                    prev ? { ...prev, projectId: undefined, projectName: undefined } : prev,
                  );
                  setSaveStatus("idle");
                  lastSavedSigRef.current = null;
                  lastSavedHistCountRef.current = 0;
                }}
              />
            </Suspense>
          )}

          {activeTab === "test-lab" && (
            <Suspense
              fallback={
                <div className="glass-panel rounded-2xl p-8 flex items-center justify-center gap-2 text-sm text-[#94A8CE]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#00F5D4]" aria-hidden="true" />
                  Loading Test Lab…
                </div>
              }
            >
              <TestLabTab
                simulateFailure={simulateFailure}
                onToggleSimulateFailure={setSimulateFailure}
                isGuest={isGuest}
                onRequireSignIn={() => openGuestLimitPopup("test_lab_live")}
              />
            </Suspense>
          )}

          {activeTab === "how-it-works" && <HowItStaysHonestTab />}
        </main>

        <footer className="border-t border-white/10 bg-[#030817]/88 py-5 backdrop-blur-md">
          <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#94A8CE]">
            <span>
              BriefReady &middot; CodeWarriors India 2026 BuildX, Final Round &middot; Team Code Vanguard &middot; Agentic AI
            </span>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="tabular-nums text-[#C2CEE8]">
                AI calls used this session: <strong className="text-[#00F5D4] font-semibold">{aiCallCount}</strong>
              </span>
              <span aria-hidden="true" className="hidden sm:inline text-white/20">&middot;</span>
              <span>Sign-in is optional &middot; Only projects you save are stored in SQLite</span>
            </div>
          </div>
        </footer>
      </div>

        <GuestLimitModal
          open={guestModalOpen}
          reason={guestModalReason}
          onClose={() => setGuestModalOpen(false)}
        />

        {clearConfirmOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="clear-session-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
          >
            <div className="glass-panel max-w-sm w-full rounded-2xl border border-white/15 p-5 space-y-4 shadow-2xl">
              <div className="space-y-1.5">
                <h2 id="clear-session-title" className="text-base font-semibold text-white">
                  Clear current session?
                </h2>
                <p className="text-xs text-[#C2CEE8] leading-relaxed">
                  {hasUnsavedWork
                    ? "You have unsaved work on screen. Clearing will remove the request text and current results."
                    : "This will clear the request text and results currently on screen. Saved projects are not deleted."}
                </p>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setClearConfirmOpen(false)}
                  className="cta-ghost rounded-full px-4 py-1.5 text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleClearSession}
                  className="rounded-full border border-[#F43F5E]/60 bg-[#F43F5E]/25 px-4 py-1.5 text-xs font-semibold text-[#FECDD3] hover:bg-[#F43F5E]/35 cursor-pointer"
                >
                  Clear session
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <PrintableBriefReport state={agentState} />
    </>
  );
}
