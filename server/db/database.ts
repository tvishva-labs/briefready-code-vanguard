import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import { GUEST_ANALYSIS_LIMIT } from "../../src/data/limits.ts";

export { GUEST_ANALYSIS_LIMIT };
export type ProjectCategory = "website" | "mobile_app" | "ecommerce";

export const VALID_CATEGORIES = new Set<ProjectCategory>(["website", "mobile_app", "ecommerce"]);
export const CURRENT_SCHEMA_VERSION = 1;

export const GUEST_ROUTE_LIMITS = {
  "correct-quotes": 15,
  "extract-reply": 20,
  "detect-conflicts": 10,
} as const;

export type GuestLimitedRoute = keyof typeof GUEST_ROUTE_LIMITS;

export const ALLOWED_HISTORY_EVENTS = new Set<string>([
  "requirement_confirmed",
  "requirement_edited",
  "requirement_rejected",
  "client_reply_received",
  "conflict_detected",
  "conflict_resolved",
  "decision_changed",
  "category_changed",
  "project_saved",
  "project_imported",
]);

export interface HistoryEventInput {
  eventType: string;
  decisionId?: string | null;
  oldValue?: string | null;
  newValue?: string | null;
  sourceQuote?: string | null;
  sourceLabel?: string | null;
  createdAt?: string;
}

export interface ProjectSummaryRow {
  id: string;
  name: string;
  category: ProjectCategory;
  readiness: number;
  schemaVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectDetailRow extends ProjectSummaryRow {
  state: Record<string, unknown>;
}

export interface HistoryRow {
  id: number;
  eventType: string;
  decisionId: string | null;
  oldValue: string | null;
  newValue: string | null;
  sourceQuote: string | null;
  sourceLabel: string | null;
  createdAt: string;
}

const DEFAULT_DB_PATH = path.resolve(process.cwd(), "data", "briefready.db");

function resolveDbPath(): string {
  const configured = process.env.DB_PATH?.trim();
  if (!configured) return DEFAULT_DB_PATH;
  return path.isAbsolute(configured)
    ? configured
    : path.resolve(process.cwd(), configured);
}

export const DB_PATH = resolveDbPath();

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(DB_PATH);
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA journal_mode = WAL;");

  db.exec(`
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      owner TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('website', 'mobile_app', 'ecommerce')),
      readiness INTEGER NOT NULL DEFAULT 0,
      state_json TEXT NOT NULL,
      schema_version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      decision_id TEXT,
      old_value TEXT,
      new_value TEXT,
      source_quote TEXT,
      source_label TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_history_project_id
      ON history(project_id, id ASC);

    CREATE TABLE IF NOT EXISTS guest_usage (
      owner TEXT PRIMARY KEY,
      used_count INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS guest_route_usage (
      owner TEXT NOT NULL,
      route TEXT NOT NULL,
      used_count INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (owner, route)
    );
  `);

  // Safe migration if an existing SQLite DB still uses legacy owner_hash column
  const columns = db.prepare("PRAGMA table_info(projects)").all() as Array<{ name: string }>;
  const hasOwner = columns.some((c) => c.name === "owner");
  const hasLegacyOwnerHash = columns.some((c) => c.name === "owner_hash");
  if (!hasOwner && hasLegacyOwnerHash) {
    db.exec("ALTER TABLE projects RENAME COLUMN owner_hash TO owner;");
    db.exec("DROP INDEX IF EXISTS idx_projects_owner_updated;");
    db.exec("UPDATE projects SET owner = 'guest:' || owner WHERE owner NOT LIKE 'user:%' AND owner NOT LIKE 'guest:%';");
  }
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_projects_owner_updated
      ON projects(owner, updated_at DESC);
  `);

  dbInstance = db;
  return db;
}

export function closeDb(): void {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // ignore close errors
    }
    dbInstance = null;
  }
}

/**
 * Computes SHA-256 hash of a workspace key. Raw keys are never logged or stored.
 */
export function hashWorkspaceKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey, "utf8").digest("hex");
}

export function formatUserOwner(uid: string): string {
  return `user:${uid}`;
}

export function formatGuestOwner(rawWorkspaceKey: string): string {
  return `guest:${hashWorkspaceKey(rawWorkspaceKey)}`;
}

/**
 * Migrates older saved project state payloads cleanly to CURRENT_SCHEMA_VERSION.
 */
export function migrateProjectState(
  rawState: Record<string, unknown>,
  schemaVersion: number,
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...rawState };
  if (schemaVersion <= 1) {
    if (!Array.isArray(next.issues)) next.issues = [];
    if (!Array.isArray(next.historyEvents)) next.historyEvents = [];
    if (!Array.isArray(next.replies)) next.replies = [];
    if (!Array.isArray(next.deliverables)) next.deliverables = [];
    if (!next.category || !VALID_CATEGORIES.has(next.category as ProjectCategory)) {
      next.category = "website";
    }
  }
  return next;
}

function sanitizeOptionalText(value: unknown, maxLen: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLen) : null;
}

function runInTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (err) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // ignore rollback errors
    }
    throw err;
  }
}

export function listProjectsForOwner(ownerHash: string): ProjectSummaryRow[] {
  const db = getDb();
  const stmt = db.prepare(`
    SELECT id, name, category, readiness, schema_version, created_at, updated_at
    FROM projects
    WHERE owner = ?
    ORDER BY updated_at DESC
  `);
  const rows = stmt.all(ownerHash) as Array<{
    id: string;
    name: string;
    category: ProjectCategory;
    readiness: number;
    schema_version: number;
    created_at: string;
    updated_at: string;
  }>;
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    category: r.category,
    readiness: r.readiness,
    schemaVersion: r.schema_version,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

export function getProjectForOwner(ownerHash: string, projectId: string): ProjectDetailRow | null {
  const db = getDb();
  const stmt = db.prepare(`
    SELECT id, name, category, readiness, state_json, schema_version, created_at, updated_at
    FROM projects
    WHERE id = ? AND owner = ?
  `);
  const row = stmt.get(projectId, ownerHash) as
    | {
        id: string;
        name: string;
        category: ProjectCategory;
        readiness: number;
        state_json: string;
        schema_version: number;
        created_at: string;
        updated_at: string;
      }
    | undefined;
  if (!row) return null;

  let parsed: Record<string, unknown> = {};
  try {
    const candidate = JSON.parse(row.state_json);
    if (candidate && typeof candidate === "object" && !Array.isArray(candidate)) {
      parsed = migrateProjectState(candidate as Record<string, unknown>, row.schema_version);
    }
  } catch {
    parsed = {};
  }

  return {
    id: row.id,
    name: row.name,
    category: row.category,
    readiness: row.readiness,
    schemaVersion: row.schema_version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    state: parsed,
  };
}

export function getHistoryForProject(ownerHash: string, projectId: string): HistoryRow[] | null {
  const db = getDb();
  const exists = db
    .prepare("SELECT 1 FROM projects WHERE id = ? AND owner = ?")
    .get(projectId, ownerHash);
  if (!exists) return null;

  const rows = db
    .prepare(`
      SELECT id, event_type, decision_id, old_value, new_value, source_quote, source_label, created_at
      FROM history
      WHERE project_id = ?
      ORDER BY id ASC
    `)
    .all(projectId) as Array<{
    id: number;
    event_type: string;
    decision_id: string | null;
    old_value: string | null;
    new_value: string | null;
    source_quote: string | null;
    source_label: string | null;
    created_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    eventType: r.event_type,
    decisionId: r.decision_id,
    oldValue: r.old_value,
    newValue: r.new_value,
    sourceQuote: r.source_quote,
    sourceLabel: r.source_label,
    createdAt: r.created_at,
  }));
}

function insertHistoryRows(
  db: DatabaseSync,
  projectId: string,
  events: HistoryEventInput[],
): void {
  if (events.length === 0) return;
  const existsStmt = db.prepare(`
    SELECT 1 FROM history
    WHERE project_id = ?
      AND event_type = ?
      AND COALESCE(decision_id, '') = COALESCE(?, '')
      AND COALESCE(old_value, '') = COALESCE(?, '')
      AND COALESCE(new_value, '') = COALESCE(?, '')
      AND COALESCE(source_quote, '') = COALESCE(?, '')
      AND COALESCE(source_label, '') = COALESCE(?, '')
      AND created_at = ?
    LIMIT 1
  `);
  const insertStmt = db.prepare(`
    INSERT INTO history (
      project_id, event_type, decision_id, old_value, new_value, source_quote, source_label, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const seenInBatch = new Set<string>();
  for (const ev of events.slice(-1000)) {
    const eventType = ALLOWED_HISTORY_EVENTS.has(ev.eventType) ? ev.eventType : "project_saved";
    const decisionId = sanitizeOptionalText(ev.decisionId, 80);
    const oldValue = sanitizeOptionalText(ev.oldValue, 500);
    const newValue = sanitizeOptionalText(ev.newValue, 500);
    const sourceQuote = sanitizeOptionalText(ev.sourceQuote, 500);
    const sourceLabel = sanitizeOptionalText(ev.sourceLabel, 120);
    const createdAt =
      typeof ev.createdAt === "string" && !Number.isNaN(Date.parse(ev.createdAt))
        ? ev.createdAt
        : new Date().toISOString();

    const sig = JSON.stringify([
      eventType,
      decisionId ?? "",
      oldValue ?? "",
      newValue ?? "",
      sourceQuote ?? "",
      sourceLabel ?? "",
      createdAt,
    ]);
    if (seenInBatch.has(sig)) continue;
    seenInBatch.add(sig);

    const already = existsStmt.get(
      projectId,
      eventType,
      decisionId,
      oldValue,
      newValue,
      sourceQuote,
      sourceLabel,
      createdAt,
    );
    if (already) continue;

    insertStmt.run(
      projectId,
      eventType,
      decisionId,
      oldValue,
      newValue,
      sourceQuote,
      sourceLabel,
      createdAt,
    );
  }
}

export function createProject(params: {
  id?: string;
  ownerHash: string;
  name: string;
  category: ProjectCategory;
  readiness: number;
  state: Record<string, unknown>;
  historyEvents?: HistoryEventInput[];
  overwriteExisting?: boolean;
}): { project: ProjectSummaryRow | null; conflict?: boolean } {
  const db = getDb();
  const now = new Date().toISOString();
  const requestedId =
    typeof params.id === "string" && /^[a-zA-Z0-9_-]{8,80}$/.test(params.id)
      ? params.id
      : crypto.randomUUID();
  const stateJson = JSON.stringify(params.state);
  const clampedReadiness = Math.max(0, Math.min(100, Math.round(params.readiness)));

  return runInTransaction(db, () => {
    const existing = db
      .prepare("SELECT owner, created_at FROM projects WHERE id = ?")
      .get(requestedId) as { owner: string; created_at: string } | undefined;

    if (existing) {
      // Never reveal or overwrite another owner's project ID.
      if (existing.owner !== params.ownerHash) {
        return { project: null, conflict: true };
      }
      if (!params.overwriteExisting) {
        return { project: null, conflict: true };
      }
      db.prepare(`
        UPDATE projects
        SET name = ?, category = ?, readiness = ?, state_json = ?, schema_version = ?, updated_at = ?
        WHERE id = ? AND owner = ?
      `).run(
        params.name,
        params.category,
        clampedReadiness,
        stateJson,
        CURRENT_SCHEMA_VERSION,
        now,
        requestedId,
        params.ownerHash,
      );
      insertHistoryRows(db, requestedId, params.historyEvents ?? []);
      return {
        project: {
          id: requestedId,
          name: params.name,
          category: params.category,
          readiness: clampedReadiness,
          schemaVersion: CURRENT_SCHEMA_VERSION,
          createdAt: existing.created_at,
          updatedAt: now,
        },
      };
    }

    db.prepare(`
      INSERT INTO projects (
        id, owner, name, category, readiness, state_json, schema_version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      requestedId,
      params.ownerHash,
      params.name,
      params.category,
      clampedReadiness,
      stateJson,
      CURRENT_SCHEMA_VERSION,
      now,
      now,
    );

    const events: HistoryEventInput[] =
      params.historyEvents && params.historyEvents.length > 0
        ? params.historyEvents
        : [
            {
              eventType: "project_saved",
              newValue: params.name,
              sourceLabel: "Workspace",
              createdAt: now,
            },
          ];
    insertHistoryRows(db, requestedId, events);

    return {
      project: {
        id: requestedId,
        name: params.name,
        category: params.category,
        readiness: clampedReadiness,
        schemaVersion: CURRENT_SCHEMA_VERSION,
        createdAt: now,
        updatedAt: now,
      },
    };
  });
}

export function updateProjectForOwner(params: {
  ownerHash: string;
  projectId: string;
  name?: string;
  category?: ProjectCategory;
  readiness?: number;
  state?: Record<string, unknown>;
  historyEvents?: HistoryEventInput[];
}): ProjectSummaryRow | null {
  const db = getDb();
  const now = new Date().toISOString();

  return runInTransaction(db, () => {
    const existing = db
      .prepare(
        "SELECT id, name, category, readiness, state_json, created_at FROM projects WHERE id = ? AND owner = ?",
      )
      .get(params.projectId, params.ownerHash) as
      | {
          id: string;
          name: string;
          category: ProjectCategory;
          readiness: number;
          state_json: string;
          created_at: string;
        }
      | undefined;

    if (!existing) return null;

    const nextName = params.name ?? existing.name;
    const nextCategory = params.category ?? existing.category;
    const nextReadiness =
      params.readiness !== undefined
        ? Math.max(0, Math.min(100, Math.round(params.readiness)))
        : existing.readiness;
    const nextStateJson =
      params.state !== undefined ? JSON.stringify(params.state) : existing.state_json;

    db.prepare(`
      UPDATE projects
      SET name = ?, category = ?, readiness = ?, state_json = ?, schema_version = ?, updated_at = ?
      WHERE id = ? AND owner = ?
    `).run(
      nextName,
      nextCategory,
      nextReadiness,
      nextStateJson,
      CURRENT_SCHEMA_VERSION,
      now,
      params.projectId,
      params.ownerHash,
    );

    const events: HistoryEventInput[] = [];
    const incoming = params.historyEvents ?? [];
    const hasCategoryChangeEvent = incoming.some(
      (ev) =>
        ev.eventType === "category_changed" &&
        ev.oldValue === existing.category &&
        ev.newValue === params.category,
    );
    if (params.category && params.category !== existing.category && !hasCategoryChangeEvent) {
      events.push({
        eventType: "category_changed",
        oldValue: existing.category,
        newValue: params.category,
        sourceLabel: "Workspace",
        createdAt: now,
      });
    }
    if (incoming.length > 0) {
      events.push(...incoming);
    }
    insertHistoryRows(db, params.projectId, events);

    return {
      id: existing.id,
      name: nextName,
      category: nextCategory,
      readiness: nextReadiness,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      createdAt: existing.created_at,
      updatedAt: now,
    };
  });
}

export function deleteProjectForOwner(ownerHash: string, projectId: string): boolean {
  const db = getDb();
  const result = db
    .prepare("DELETE FROM projects WHERE id = ? AND owner = ?")
    .run(projectId, ownerHash);
  return result.changes > 0;
}

export interface GuestUsageRow {
  used: number;
  limit: number;
  remaining: number;
}

export function getGuestAnalysisUsage(guestOwner: string): GuestUsageRow {
  const db = getDb();
  const row = db
    .prepare("SELECT used_count FROM guest_usage WHERE owner = ?")
    .get(guestOwner) as { used_count: number } | undefined;
  const used = Math.max(0, Number(row?.used_count ?? 0));
  return {
    used,
    limit: GUEST_ANALYSIS_LIMIT,
    remaining: Math.max(0, GUEST_ANALYSIS_LIMIT - used),
  };
}

export function incrementGuestAnalysisUsage(guestOwner: string): GuestUsageRow {
  const db = getDb();
  const now = new Date().toISOString();
  return runInTransaction(db, () => {
    db.prepare(`
      INSERT INTO guest_usage (owner, used_count, updated_at)
      VALUES (?, 1, ?)
      ON CONFLICT(owner) DO UPDATE SET
        used_count = used_count + 1,
        updated_at = excluded.updated_at
    `).run(guestOwner, now);

    const row = db
      .prepare("SELECT used_count FROM guest_usage WHERE owner = ?")
      .get(guestOwner) as { used_count: number } | undefined;
    const used = Math.max(0, Number(row?.used_count ?? 0));
    return {
      used,
      limit: GUEST_ANALYSIS_LIMIT,
      remaining: Math.max(0, GUEST_ANALYSIS_LIMIT - used),
    };
  });
}

export function getGuestRouteUsage(guestOwner: string, route: GuestLimitedRoute): GuestUsageRow {
  const db = getDb();
  const limit = GUEST_ROUTE_LIMITS[route];
  const row = db
    .prepare("SELECT used_count FROM guest_route_usage WHERE owner = ? AND route = ?")
    .get(guestOwner, route) as { used_count: number } | undefined;
  const used = Math.max(0, Number(row?.used_count ?? 0));
  return {
    used,
    limit,
    remaining: Math.max(0, limit - used),
  };
}

export function incrementGuestRouteUsage(guestOwner: string, route: GuestLimitedRoute): GuestUsageRow {
  const db = getDb();
  const limit = GUEST_ROUTE_LIMITS[route];
  const now = new Date().toISOString();
  return runInTransaction(db, () => {
    db.prepare(`
      INSERT INTO guest_route_usage (owner, route, used_count, updated_at)
      VALUES (?, ?, 1, ?)
      ON CONFLICT(owner, route) DO UPDATE SET
        used_count = used_count + 1,
        updated_at = excluded.updated_at
    `).run(guestOwner, route, now);

    const row = db
      .prepare("SELECT used_count FROM guest_route_usage WHERE owner = ? AND route = ?")
      .get(guestOwner, route) as { used_count: number } | undefined;
    const used = Math.max(0, Number(row?.used_count ?? 0));
    return {
      used,
      limit,
      remaining: Math.max(0, limit - used),
    };
  });
}

/**
 * Moves saved projects belonging to a hashed guest workspace key to a signed-in user account.
 * Leaves guest_usage intact so signing in or switching back never resets the guest analysis limit.
 */
export function migrateGuestProjectsToUser(guestOwner: string, userOwner: string): number {
  const db = getDb();
  return runInTransaction(db, () => {
    const result = db
      .prepare("UPDATE projects SET owner = ? WHERE owner = ?")
      .run(userOwner, guestOwner);
    return Number(result.changes ?? 0);
  });
}

export function getStorageInfo() {
  getDb();
  return {
    engine: "node:sqlite",
    nodeVersion: process.version,
    dbConfigured: Boolean(process.env.DB_PATH),
    ephemeralWarning:
      "Saved projects are stored in SQLite on the server disk. Storage durability depends on the hosting environment; redeployments on ephemeral containers may reset disk files. Export a JSON backup to preserve your work.",
  };
}
