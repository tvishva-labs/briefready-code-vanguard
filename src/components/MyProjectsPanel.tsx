import { useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  FolderOpen,
  Loader2,
  Pencil,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { DecisionHistoryPanel } from "./DecisionHistoryPanel.tsx";
import { CATEGORY_LABELS } from "../data/checklist.ts";
import {
  buildBackupPayload,
  createSavedProject,
  listSavedProjects,
  deleteSavedProject,
  fetchProjectHistory,
  fetchSavedProject,
  getProjectNameSaveState,
  MAX_PROJECT_NAME_LENGTH,
  type StorageInfo,
  updateSavedProject,
  validateBackupPayload,
  type BackupFilePayload,
} from "../services/projectsApi.ts";
import type { ProjectHistoryEvent, SavedProjectSummary } from "../types.ts";

interface MyProjectsPanelProps {
  projects: SavedProjectSummary[];
  activeProjectId?: string;
  storageInfo: StorageInfo | null;
  loading: boolean;
  error?: string;
  isGuest?: boolean;
  onLoadDemoProject?: () => Promise<void>;
  onRefresh: () => Promise<void>;
  onOpenProject: (id: string) => Promise<void>;
  onDeletedActive: () => void;
  onRenamedActive?: (id: string, name: string) => void;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function MyProjectsPanel({
  projects,
  activeProjectId,
  storageInfo,
  loading,
  error,
  isGuest = false,
  onLoadDemoProject,
  onRefresh,
  onOpenProject,
  onDeletedActive,
  onRenamedActive,
}: MyProjectsPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [renameError, setRenameError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [renamingBusyId, setRenamingBusyId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [failedImport, setFailedImport] = useState<{
    payload: BackupFilePayload;
    overwriteExisting: boolean;
  } | null>(null);
  const [pendingImport, setPendingImport] = useState<{
    payload: BackupFilePayload;
    collisions: string[];
  } | null>(null);
  const [openHistoryId, setOpenHistoryId] = useState<string | null>(null);
  const [historyLoadingId, setHistoryLoadingId] = useState<string | null>(null);
  const [historyByProject, setHistoryByProject] = useState<Record<string, ProjectHistoryEvent[]>>({});
  const [historyError, setHistoryError] = useState<Record<string, string>>({});

  const importInFlightRef = useRef(false);
  const deleteInFlightRef = useRef(false);
  const renameInFlightRef = useRef(false);
  const exportInFlightRef = useRef(false);

  const handleExportBackup = async () => {
    if (exportInFlightRef.current || projects.length === 0) return;
    exportInFlightRef.current = true;
    setExporting(true);
    setLocalError(null);
    setBusyMessage("Preparing backup…");
    try {
      const records = await Promise.all(
        projects.map(async (p) => {
          const detail = await fetchSavedProject(p.id);
          const history = await fetchProjectHistory(p.id);
          return { summary: p, state: detail.state, history };
        }),
      );
      const payload = buildBackupPayload(records);
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `briefready-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setBusyMessage(`Exported ${records.length} project(s).`);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Backup export failed.");
      setBusyMessage(null);
    } finally {
      exportInFlightRef.current = false;
      setExporting(false);
    }
  };

  const commitImport = async (payload: BackupFilePayload, overwriteExisting: boolean) => {
    if (importInFlightRef.current) return;
    importInFlightRef.current = true;
    setImporting(true);
    setLocalError(null);
    setFailedImport(null);
    setBusyMessage("Importing projects…");
    try {
      let importedCount = 0;
      // Projects already in this workspace are skipped unless overwriting, so a retry can finish.
      const mine = new Set((await listSavedProjects()).map((p) => p.id));
      for (const proj of payload.projects) {
        if (!overwriteExisting && proj.id && mine.has(proj.id)) continue;
        const input = {
          id: proj.id,
          name: proj.name,
          category: proj.category,
          readiness: proj.readiness,
          state: proj.state,
          historyEvents: [
            ...(proj.historyEvents ?? []),
            {
              eventType: "project_imported" as const,
              newValue: proj.name,
              sourceLabel: "JSON backup",
              createdAt: new Date().toISOString(),
            },
          ],
          overwriteExisting,
        };
        try {
          await createSavedProject(input);
        } catch (err) {
          // The ID belongs to another workspace: import as a new copy.
          if ((err as { code?: string }).code !== "PROJECT_ID_CONFLICT") throw err;
          await createSavedProject({ ...input, id: undefined });
        }
        importedCount += 1;
      }
      setPendingImport(null);
      setFailedImport(null);
      await onRefresh();
      setBusyMessage(`Imported ${importedCount} project(s).`);
    } catch (err) {
      setLocalError(
        `Not saved — ${err instanceof Error ? err.message : "Import failed. Existing projects were not removed."}`,
      );
      setFailedImport({ payload, overwriteExisting });
      setBusyMessage(null);
    } finally {
      importInFlightRef.current = false;
      setImporting(false);
    }
  };

  const handleImportFile = async (file: File | null) => {
    if (!file || importInFlightRef.current) return;
    setLocalError(null);
    setFailedImport(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const validation = validateBackupPayload(parsed);
      if (!validation.ok) {
        setLocalError(validation.error);
        return;
      }
      const existingIds = new Set(projects.map((p) => p.id));
      const collisions = validation.payload.projects
        .filter((p) => p.id && existingIds.has(p.id))
        .map((p) => p.name);
      if (collisions.length > 0) {
        setPendingImport({ payload: validation.payload, collisions });
        return;
      }
      await commitImport(validation.payload, false);
    } catch {
      setLocalError("Could not parse backup file. Choose a valid BriefReady JSON backup.");
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleRenameSubmit = async (id: string, storedName: string) => {
    const clean = renameDraft.trim().slice(0, MAX_PROJECT_NAME_LENGTH);
    if (!clean || clean === storedName.trim() || renameInFlightRef.current) return;
    renameInFlightRef.current = true;
    setRenamingBusyId(id);
    setRenameError(null);
    setLocalError(null);
    try {
      await updateSavedProject(id, { name: clean });
      if (activeProjectId === id) {
        onRenamedActive?.(id, clean);
      }
      setRenamingId(null);
      setRenameDraft("");
      setRenameError(null);
      await onRefresh();
    } catch {
      setRenameError("Could not save. Try again.");
    } finally {
      renameInFlightRef.current = false;
      setRenamingBusyId(null);
    }
  };

  const handleDeleteConfirm = async (id: string) => {
    if (deleteInFlightRef.current) return;
    deleteInFlightRef.current = true;
    setDeletingId(id);
    setLocalError(null);
    try {
      await deleteSavedProject(id);
      setConfirmDeleteId(null);
      if (activeProjectId === id) {
        onDeletedActive();
      }
      await onRefresh();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Delete failed.");
    } finally {
      deleteInFlightRef.current = false;
      setDeletingId(null);
    }
  };

  const handleOpen = async (id: string) => {
    if (openingId) return;
    setOpeningId(id);
    try {
      await onOpenProject(id);
    } finally {
      setOpeningId(null);
    }
  };

  const handleLoadDemo = async () => {
    if (!onLoadDemoProject || loadingDemo) return;
    setLoadingDemo(true);
    try {
      await onLoadDemoProject();
    } finally {
      setLoadingDemo(false);
    }
  };

  const handleToggleHistory = async (id: string) => {
    if (openHistoryId === id) {
      setOpenHistoryId(null);
      return;
    }
    setOpenHistoryId(id);
    setHistoryLoadingId(id);
    setHistoryError((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    try {
      const events = await fetchProjectHistory(id);
      setHistoryByProject((prev) => ({ ...prev, [id]: events }));
    } catch (err) {
      setHistoryError((prev) => ({
        ...prev,
        [id]: err instanceof Error ? err.message : "Could not load project history.",
      }));
    } finally {
      setHistoryLoadingId((cur) => (cur === id ? null : cur));
    }
  };

  return (
    <section className="glass-panel rounded-2xl p-6 space-y-5 animate-card-in">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <span className="section-tag mb-1.5">Project Memory</span>
          <h1 className="text-xl font-bold text-white flex items-center gap-2">
            <FolderOpen className="h-5 w-5 text-[#00F5D4]" aria-hidden="true" />
            My Projects
          </h1>
          <p className="text-sm font-light text-[#B8C4E0] mt-1">
            Reopen saved projects with zero AI calls, review decision history, or export a JSON backup.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isGuest && onLoadDemoProject && (
            <button
              type="button"
              onClick={() => void handleLoadDemo()}
              disabled={loadingDemo}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#00F5D4]/60 bg-[#00F5D4]/12 px-4 py-2 text-xs font-medium text-[#5EFCE0] hover:bg-[#00F5D4]/20 disabled:opacity-50 cursor-pointer"
            >
              {loadingDemo ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {loadingDemo ? "Loading…" : "Load demo project"}
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleExportBackup()}
            disabled={projects.length === 0 || exporting}
            className="cta-ghost inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium disabled:opacity-40 cursor-pointer"
          >
            {exporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {exporting ? "Exporting…" : "Export Backup"}
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={importing}
            className="cta-mint inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium disabled:opacity-50 cursor-pointer"
          >
            {importing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {importing ? "Importing…" : "Import Backup"}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => void handleImportFile(e.target.files?.[0] ?? null)}
          />
        </div>
      </div>

      {/* Honest storage durability notice */}
      <div className="flex items-start gap-2.5 rounded-xl border border-[#FBBF24]/30 bg-[#FBBF24]/8 px-4 py-3 text-xs text-[#FDE68A]">
        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-[#FBBF24]" aria-hidden="true" />
        <p className="leading-relaxed">
          {isGuest && (
            <strong className="text-white block mb-0.5">
              Guest projects are temporary and tied to this browser.
            </strong>
          )}
          {storageInfo?.ephemeralWarning ??
            "BriefReady does not save a project until you choose Save Project. Saved projects are stored in the application's SQLite database. Storage durability depends on the hosting environment. Export a backup to preserve your work."}
        </p>
      </div>

      {(error || localError) && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#F43F5E]/40 bg-[#F43F5E]/10 px-4 py-3 text-xs text-[#FDA4AF]"
        >
          <span>{localError || error}</span>
          {failedImport && (
            <button
              type="button"
              disabled={importing}
              onClick={() => void commitImport(failedImport.payload, failedImport.overwriteExisting)}
              className="inline-flex items-center gap-1 rounded-full border border-[#F43F5E]/55 bg-[#F43F5E]/20 px-3 py-1 text-[11px] font-medium text-white hover:bg-[#F43F5E]/30 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              Retry
            </button>
          )}
        </div>
      )}

      {busyMessage && !localError && (
        <p className="text-xs text-[#5EFCE0]">{busyMessage}</p>
      )}

      {pendingImport && (
        <div className="rounded-xl border border-[#FBBF24]/45 bg-[#1A1408]/80 p-4 space-y-3 text-xs text-[#FDE68A]">
          <p className="font-semibold text-white">
            Confirm overwrite for existing project(s): {pendingImport.collisions.join(", ")}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={importing}
              onClick={() => void commitImport(pendingImport.payload, true)}
              className="cta-mint inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-medium disabled:opacity-50 cursor-pointer"
            >
              {importing && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}
              {importing ? "Overwriting…" : "Overwrite existing"}
            </button>
            <button
              type="button"
              disabled={importing}
              onClick={() => setPendingImport(null)}
              className="cta-ghost rounded-full px-4 py-1.5 text-xs font-medium disabled:opacity-50 cursor-pointer"
            >
              Cancel import
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <p className="text-sm text-[#94A8CE]">Loading saved projects…</p>
      ) : projects.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/15 bg-[#050C1E]/50 px-5 py-8 text-center text-sm text-[#94A8CE]">
          No saved projects yet. Analyse a request and click <strong className="text-white">Save Project</strong> to keep it here.
        </div>
      ) : (
        <ul className="divide-y divide-white/10">
          {projects.map((p) => {
            const isRenaming = renamingId === p.id;
            const isConfirmDelete = confirmDeleteId === p.id;
            const isCurrent = activeProjectId === p.id;

            return (
              <li key={p.id} className="py-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  {isRenaming ? (() => {
                    const renameVisual = getProjectNameSaveState({
                      draft: renameDraft,
                      storedName: p.name,
                      saveStatus: renamingBusyId === p.id ? "saving" : renameError ? "error" : "saved",
                      hasProjectId: true,
                    });
                    return (
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            maxLength={MAX_PROJECT_NAME_LENGTH}
                            value={renameDraft}
                            onChange={(e) => {
                              setRenameDraft(e.target.value.slice(0, MAX_PROJECT_NAME_LENGTH));
                              if (renameError) setRenameError(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                if (!renameVisual.disabled && renameVisual.isDirty) {
                                  void handleRenameSubmit(p.id, p.name);
                                }
                              } else if (e.key === "Escape") {
                                e.preventDefault();
                                setRenameDraft(p.name);
                                setRenameError(null);
                                setRenamingId(null);
                              }
                            }}
                            aria-label="Rename project"
                            className="rounded-full border border-[#00F5D4]/45 bg-[#050C1E] px-3 py-1 text-xs text-white focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={renameVisual.disabled}
                            onClick={() => void handleRenameSubmit(p.id, p.name)}
                            className="cta-mint inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                          >
                            {renamingBusyId === p.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                            ) : renameVisual.showCheck ? (
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            ) : null}
                            {renameVisual.label}
                          </button>
                          <button
                            type="button"
                            disabled={renamingBusyId === p.id}
                            onClick={() => {
                              setRenameDraft(p.name);
                              setRenameError(null);
                              setRenamingId(null);
                            }}
                            className="text-xs text-[#94A8CE] hover:text-white disabled:opacity-50 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                        {renameError && (
                          <p role="alert" className="text-[11px] text-[#FDA4AF]">
                            {renameError}
                          </p>
                        )}
                      </div>
                    );
                  })() : (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-white truncate">
                        {p.name}
                      </span>
                      {isCurrent && (
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#00F5D4]">
                          Open
                        </span>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#94A8CE]">
                    <span>{CATEGORY_LABELS[p.category]}</span>
                    <span className="tabular-nums">Readiness: {p.readiness}/100</span>
                    <span>Updated {formatDate(p.updatedAt)}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={openingId !== null}
                    onClick={() => void handleOpen(p.id)}
                    className="cta-mint inline-flex items-center gap-1 rounded-full px-4 py-1.5 text-xs font-medium disabled:opacity-50 cursor-pointer"
                  >
                    {openingId === p.id && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}
                    {openingId === p.id ? "Opening…" : "Open"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleHistory(p.id)}
                    aria-expanded={openHistoryId === p.id}
                    className="cta-ghost inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs cursor-pointer"
                  >
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    History
                  </button>
                  <button
                    type="button"
                    disabled={renamingBusyId !== null}
                    onClick={() => {
                      setRenamingId(p.id);
                      setRenameDraft(p.name);
                      setRenameError(null);
                    }}
                    className="cta-ghost inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs disabled:opacity-50 cursor-pointer"
                  >
                    <Pencil className="h-3 w-3" aria-hidden="true" />
                    Rename
                  </button>
                  {isConfirmDelete ? (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={deletingId === p.id}
                        onClick={() => void handleDeleteConfirm(p.id)}
                        className="inline-flex items-center gap-1 rounded-full bg-[#F43F5E]/25 border border-[#F43F5E]/50 px-3 py-1.5 text-xs font-medium text-[#FDA4AF] disabled:opacity-50 cursor-pointer"
                      >
                        {deletingId === p.id && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}
                        {deletingId === p.id ? "Deleting…" : "Confirm delete"}
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === p.id}
                        onClick={() => setConfirmDeleteId(null)}
                        className="text-xs text-[#94A8CE] hover:text-white disabled:opacity-50 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={deletingId !== null}
                      onClick={() => setConfirmDeleteId(p.id)}
                      className="rounded-full border border-white/15 px-3 py-1.5 text-xs text-[#94A8CE] hover:border-[#F43F5E]/50 hover:text-[#FDA4AF] disabled:opacity-50 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5 inline -mt-0.5 mr-1" aria-hidden="true" />
                      Delete
                    </button>
                  )}
                </div>
                </div>

                {openHistoryId === p.id && (
                  <div className="pl-1 sm:pl-3">
                    {historyLoadingId === p.id ? (
                      <p className="text-xs text-[#94A8CE] flex items-center gap-1.5 py-2">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#00F5D4]" aria-hidden="true" />
                        Loading history…
                      </p>
                    ) : historyError[p.id] ? (
                      <p role="alert" className="text-xs text-[#FDA4AF] py-2">
                        {historyError[p.id]}
                      </p>
                    ) : (historyByProject[p.id] ?? []).length === 0 ? (
                      <p className="text-xs text-[#94A8CE] py-2">
                        No history events recorded for this project yet.
                      </p>
                    ) : (
                      <DecisionHistoryPanel
                        events={historyByProject[p.id] ?? []}
                        category={p.category}
                      />
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
