import { useRef, useState } from "react";
import {
  AlertTriangle,
  Download,
  FolderOpen,
  Pencil,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { CATEGORY_LABELS } from "../data/checklist.ts";
import {
  buildBackupPayload,
  createSavedProject,
  deleteSavedProject,
  fetchProjectHistory,
  fetchSavedProject,
  type StorageInfo,
  updateSavedProject,
  validateBackupPayload,
  type BackupFilePayload,
} from "../services/projectsApi.ts";
import type { SavedProjectSummary } from "../types.ts";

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
}: MyProjectsPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<{
    payload: BackupFilePayload;
    collisions: string[];
  } | null>(null);

  const handleExportBackup = async () => {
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
    }
  };

  const commitImport = async (payload: BackupFilePayload, overwriteExisting: boolean) => {
    setLocalError(null);
    setBusyMessage("Importing projects…");
    try {
      let importedCount = 0;
      for (const proj of payload.projects) {
        await createSavedProject({
          id: proj.id,
          name: proj.name,
          category: proj.category,
          readiness: proj.readiness,
          state: proj.state,
          historyEvents: [
            ...(proj.historyEvents ?? []),
            {
              eventType: "project_imported",
              newValue: proj.name,
              sourceLabel: "JSON backup",
              createdAt: new Date().toISOString(),
            },
          ],
          overwriteExisting,
        });
        importedCount += 1;
      }
      setPendingImport(null);
      await onRefresh();
      setBusyMessage(`Imported ${importedCount} project(s).`);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Import failed.");
      setBusyMessage(null);
    }
  };

  const handleImportFile = async (file: File | null) => {
    if (!file) return;
    setLocalError(null);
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

  const handleRenameSubmit = async (id: string) => {
    const clean = renameDraft.trim();
    if (!clean) return;
    setLocalError(null);
    try {
      await updateSavedProject(id, { name: clean });
      setRenamingId(null);
      setRenameDraft("");
      await onRefresh();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Rename failed.");
    }
  };

  const handleDeleteConfirm = async (id: string) => {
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
              onClick={() => void onLoadDemoProject()}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#00F5D4]/60 bg-[#00F5D4]/12 px-4 py-2 text-xs font-medium text-[#5EFCE0] hover:bg-[#00F5D4]/20 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Load demo project
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleExportBackup()}
            disabled={projects.length === 0}
            className="cta-ghost inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium disabled:opacity-40 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export Backup
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="cta-mint inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Import Backup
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
        <div className="rounded-xl border border-[#F43F5E]/40 bg-[#F43F5E]/10 px-4 py-3 text-xs text-[#FDA4AF]">
          {localError || error}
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
              onClick={() => void commitImport(pendingImport.payload, true)}
              className="cta-mint rounded-full px-4 py-1.5 text-xs font-medium cursor-pointer"
            >
              Overwrite existing
            </button>
            <button
              type="button"
              onClick={() => setPendingImport(null)}
              className="cta-ghost rounded-full px-4 py-1.5 text-xs font-medium cursor-pointer"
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
              <li key={p.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  {isRenaming ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        className="rounded-full border border-[#00F5D4]/45 bg-[#050C1E] px-3 py-1 text-xs text-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => void handleRenameSubmit(p.id)}
                        className="cta-mint rounded-full px-3 py-1 text-xs cursor-pointer"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingId(null)}
                        className="text-xs text-[#94A8CE] hover:text-white cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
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
                    onClick={() => void onOpenProject(p.id)}
                    className="cta-mint rounded-full px-4 py-1.5 text-xs font-medium cursor-pointer"
                  >
                    Open
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRenamingId(p.id);
                      setRenameDraft(p.name);
                    }}
                    className="cta-ghost inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs cursor-pointer"
                  >
                    <Pencil className="h-3 w-3" aria-hidden="true" />
                    Rename
                  </button>
                  {isConfirmDelete ? (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleDeleteConfirm(p.id)}
                        className="rounded-full bg-[#F43F5E]/25 border border-[#F43F5E]/50 px-3 py-1.5 text-xs font-medium text-[#FDA4AF] cursor-pointer"
                      >
                        Confirm delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="text-xs text-[#94A8CE] hover:text-white cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(p.id)}
                      className="rounded-full border border-white/15 px-3 py-1.5 text-xs text-[#94A8CE] hover:border-[#F43F5E]/50 hover:text-[#FDA4AF] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5 inline -mt-0.5 mr-1" aria-hidden="true" />
                      Delete
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
