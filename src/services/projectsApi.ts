import type {
  AgentState,
  ProjectCategory,
  ProjectHistoryEvent,
  SavedProjectRecord,
  SavedProjectSummary,
} from "../types.ts";

const WORKSPACE_KEY_STORAGE = "briefready_workspace_key";
const VALID_CATEGORIES = new Set<ProjectCategory>(["website", "mobile_app", "ecommerce"]);

export interface StorageInfo {
  engine: string;
  nodeVersion: string;
  dbConfigured: boolean;
  ephemeralWarning: string;
}

export interface BackupFilePayload {
  format: "briefready-backup";
  schemaVersion: number;
  exportedAt: string;
  projects: Array<{
    id?: string;
    name: string;
    category: ProjectCategory;
    readiness: number;
    state: AgentState;
    historyEvents?: ProjectHistoryEvent[];
  }>;
}

/**
 * Generates or retrieves a cryptographically random 128-bit workspace key stored in localStorage.
 * Sent only in the X-Workspace-Key header (never in URLs or logs).
 */
let memoryWorkspaceKey: string | null = null;

export function getOrCreateWorkspaceKey(): string {
  try {
    const existing = window.localStorage.getItem(WORKSPACE_KEY_STORAGE);
    if (existing && /^[a-f0-9]{32}$/.test(existing)) {
      return existing;
    }
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    const key = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    window.localStorage.setItem(WORKSPACE_KEY_STORAGE, key);
    return key;
  } catch {
    // Storage is blocked: keep ONE key in memory so the workspace stays stable for this page.
    if (memoryWorkspaceKey) return memoryWorkspaceKey;
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    memoryWorkspaceKey = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    return memoryWorkspaceKey;
  }
}

export interface ApiAuthContext {
  mode: "user" | "guest" | "none";
  getIdToken: () => Promise<string | null>;
}

let apiAuthProvider: ApiAuthContext = {
  mode: "none",
  getIdToken: async () => null,
};

export function setApiAuthProvider(provider: ApiAuthContext): void {
  apiAuthProvider = provider;
}

export function hasStoredWorkspaceKey(): boolean {
  try {
    const existing = window.localStorage.getItem(WORKSPACE_KEY_STORAGE);
    return Boolean(existing && /^[a-f0-9]{32}$/.test(existing));
  } catch {
    return false;
  }
}

export async function getAuthHeaders(): Promise<Record<string, string>> {
  if (apiAuthProvider.mode === "user") {
    const token = await apiAuthProvider.getIdToken();
    if (!token) {
      const err = new Error("Session expired. Please sign in again.") as Error & {
        status?: number;
        code?: string;
      };
      err.status = 401;
      err.code = "INVALID_TOKEN";
      throw err;
    }
    return { Authorization: `Bearer ${token}` };
  }
  if (apiAuthProvider.mode === "guest") {
    return { "X-Workspace-Key": getOrCreateWorkspaceKey() };
  }
  const err = new Error("Please sign in or enter guest mode first.") as Error & {
    status?: number;
    code?: string;
  };
  err.status = 401;
  err.code = "AUTH_REQUIRED";
  throw err;
}

const API_TIMEOUT_MS = 15000;

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const authHeaders = await getAuthHeaders();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init.headers as Record<string, string> | undefined),
    ...authHeaders,
  };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      headers,
      signal: controller.signal,
    });
  } catch (err) {
    if (
      (err instanceof DOMException && err.name === "AbortError") ||
      (typeof err === "object" && err && (err as { name?: string }).name === "AbortError")
    ) {
      throw new Error("Server request timed out. Please try again.");
    }
    const isOffline =
      (typeof navigator !== "undefined" && navigator.onLine === false) ||
      (err instanceof TypeError && /fetch|network/i.test(err.message));
    throw new Error(
      isOffline
        ? "Network connection lost. Check your internet connection and retry."
        : "Could not reach the server. Please retry.",
    );
  } finally {
    clearTimeout(timeoutId);
  }

  const contentType = res.headers.get("content-type") || "";
  const data = contentType.includes("application/json") ? await res.json() : null;
  if (!res.ok) {
    const msg =
      typeof data?.error === "string"
        ? data.error
        : `Request failed with status ${res.status}`;
    const err = new Error(msg) as Error & { status?: number; code?: string };
    err.status = res.status;
    err.code = typeof data?.code === "string" ? data.code : undefined;
    throw err;
  }
  return data as T;
}

export async function fetchStorageInfo(): Promise<StorageInfo> {
  const res = await fetch("/api/storage-info");
  if (!res.ok) throw new Error("Could not read storage status.");
  return (await res.json()) as StorageInfo;
}

export interface GuestUsageInfo {
  unlimited: boolean;
  used: number;
  limit: number;
  remaining: number | null;
}

export async function fetchGuestUsage(): Promise<GuestUsageInfo> {
  return apiRequest<GuestUsageInfo>("/api/guest-usage");
}

/**
 * Moves any projects saved under this browser's guest workspace key into the signed-in account.
 * Safe and idempotent; never resets guest analysis usage.
 */
export async function claimGuestProjects(): Promise<number> {
  if (apiAuthProvider.mode !== "user") return 0;
  let storedKey: string | null = null;
  try {
    const existing = window.localStorage.getItem(WORKSPACE_KEY_STORAGE);
    if (existing && /^[a-f0-9]{32}$/.test(existing)) {
      storedKey = existing;
    }
  } catch {
    return 0;
  }
  if (!storedKey) return 0;

  const data = await apiRequest<{ ok: boolean; movedCount: number }>("/api/projects/claim-guest", {
    method: "POST",
    headers: {
      "X-Workspace-Key": storedKey,
    },
  });
  return Number(data?.movedCount ?? 0);
}

export async function listSavedProjects(): Promise<SavedProjectSummary[]> {
  const data = await apiRequest<{ projects: SavedProjectSummary[] }>("/api/projects");
  return data.projects ?? [];
}

export async function createSavedProject(params: {
  id?: string;
  name: string;
  category: ProjectCategory;
  readiness: number;
  state: AgentState;
  historyEvents?: ProjectHistoryEvent[];
  overwriteExisting?: boolean;
}): Promise<SavedProjectSummary> {
  const data = await apiRequest<{ project: SavedProjectSummary }>("/api/projects", {
    method: "POST",
    body: JSON.stringify(params),
  });
  return data.project;
}

export async function fetchSavedProject(id: string): Promise<SavedProjectRecord> {
  const data = await apiRequest<{ project: SavedProjectRecord }>(
    `/api/projects/${encodeURIComponent(id)}`,
  );
  return data.project;
}

export async function updateSavedProject(
  id: string,
  patch: {
    name?: string;
    category?: ProjectCategory;
    readiness?: number;
    state?: AgentState;
    historyEvents?: ProjectHistoryEvent[];
  },
): Promise<SavedProjectSummary> {
  const data = await apiRequest<{ project: SavedProjectSummary }>(
    `/api/projects/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify(patch),
    },
  );
  return data.project;
}

export async function deleteSavedProject(id: string): Promise<void> {
  await apiRequest<{ ok: boolean }>(`/api/projects/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function fetchProjectHistory(id: string): Promise<ProjectHistoryEvent[]> {
  const data = await apiRequest<{ history: ProjectHistoryEvent[] }>(
    `/api/projects/${encodeURIComponent(id)}/history`,
  );
  return data.history ?? [];
}

export function buildBackupPayload(
  records: Array<{
    summary: SavedProjectSummary;
    state: AgentState;
    history: ProjectHistoryEvent[];
  }>,
): BackupFilePayload {
  return {
    format: "briefready-backup",
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    projects: records.map((r) => ({
      id: r.summary.id,
      name: r.summary.name,
      category: r.summary.category,
      readiness: r.summary.readiness,
      state: r.state,
      historyEvents: r.history,
    })),
  };
}

export function validateBackupPayload(
  raw: unknown,
): { ok: true; payload: BackupFilePayload } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Backup file must be a JSON object." };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.format !== "briefready-backup") {
    return { ok: false, error: "Unrecognized backup format (expected 'briefready-backup')." };
  }
  if (typeof obj.schemaVersion !== "number" || obj.schemaVersion < 1 || obj.schemaVersion > 1) {
    return { ok: false, error: "Unsupported backup schema version." };
  }
  if (!Array.isArray(obj.projects) || obj.projects.length === 0) {
    return { ok: false, error: "Backup file contains no projects." };
  }
  if (obj.projects.length > 50) {
    return { ok: false, error: "Backup file exceeds maximum of 50 projects per import." };
  }

  for (let i = 0; i < obj.projects.length; i++) {
    const p = obj.projects[i] as Record<string, unknown>;
    if (!p || typeof p !== "object") {
      return { ok: false, error: `Project entry ${i + 1} is invalid.` };
    }
    if (typeof p.name !== "string" || !p.name.trim()) {
      return { ok: false, error: `Project entry ${i + 1} is missing a valid name.` };
    }
    if (typeof p.category !== "string" || !VALID_CATEGORIES.has(p.category as ProjectCategory)) {
      return { ok: false, error: `Project "${p.name}" has an unsupported category.` };
    }
    if (!p.state || typeof p.state !== "object" || Array.isArray(p.state)) {
      return { ok: false, error: `Project "${p.name}" is missing a valid state object.` };
    }
    const st = p.state as Record<string, unknown>;
    if (typeof st.originalText !== "string") {
      return { ok: false, error: `Project "${p.name}" is missing originalText in state.` };
    }
    if (p.id !== undefined && (typeof p.id !== "string" || !/^[a-zA-Z0-9_-]{8,80}$/.test(p.id))) {
      return { ok: false, error: `Project "${p.name}" has an invalid project ID.` };
    }
  }

  return { ok: true, payload: obj as unknown as BackupFilePayload };
}

export const MAX_PROJECT_NAME_LENGTH = 60;

export interface ProjectNameSaveVisual {
  label: "Save Project" | "Save" | "Saving..." | "Saved";
  disabled: boolean;
  showCheck: boolean;
  isDirty: boolean;
  isEmpty: boolean;
}

/**
 * Pure state helper for project name Save/Saving.../Saved buttons in both the
 * category bar and the My Projects Rename action.
 */
export function getProjectNameSaveState(params: {
  draft: string;
  storedName?: string;
  saveStatus: "idle" | "saving" | "saved" | "error";
  hasProjectId: boolean;
}): ProjectNameSaveVisual {
  const trimmedDraft = params.draft.trim();
  const trimmedStored = (params.storedName ?? "").trim();
  const isEmpty = trimmedDraft.length === 0;
  const isDirty = params.hasProjectId ? trimmedDraft !== trimmedStored : true;

  if (params.saveStatus === "saving") {
    return { label: "Saving...", disabled: true, showCheck: false, isDirty, isEmpty };
  }
  if (!params.hasProjectId) {
    return { label: "Save Project", disabled: false, showCheck: false, isDirty: true, isEmpty };
  }
  if (!isDirty && params.saveStatus === "saved") {
    return { label: "Saved", disabled: true, showCheck: true, isDirty: false, isEmpty };
  }
  if (!isDirty && params.saveStatus === "idle") {
    return { label: "Saved", disabled: true, showCheck: true, isDirty: false, isEmpty };
  }
  return { label: "Save", disabled: isEmpty, showCheck: false, isDirty, isEmpty };
}

/**
 * Produces a lightweight deterministic fingerprint of state changes so auto-save
 * skips writes and avoids duplicate history entries when nothing actually changed.
 */
export function computeProjectStateSignature(state: AgentState): string {
  return JSON.stringify({
    cat: state.category,
    score: state.readiness.score,
    verdict: state.readiness.verdict,
    brief: state.briefText,
    replies: state.replies.length,
    points: state.points.map((p) => [p.id, p.kind, p.reviewStatus, p.text, p.quoteVerified]),
    decisions: state.decisions.map((d) => [d.checklistId, d.state, d.summary, d.reviewStatus]),
    issues: (state.issues ?? []).map((i) => [i.id, i.status, i.resolution?.choice, i.resolution?.resolvedValue]),
    deliv: state.deliverables.map((d) => [d.id, d.checked]),
    histLen: (state.historyEvents ?? []).length,
  });
}
