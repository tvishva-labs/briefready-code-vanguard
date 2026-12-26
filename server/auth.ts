import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { type App, getApp, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let cachedApp: App | null = null;
let cachedProjectId: string | null = null;

function readFirebaseProjectId(): string | null {
  if (cachedProjectId) return cachedProjectId;
  const envProjectId = process.env.FIREBASE_PROJECT_ID?.trim();
  if (envProjectId && envProjectId !== "remixed-project-id") {
    cachedProjectId = envProjectId;
    return envProjectId;
  }
  try {
    const configPath = path.resolve(__dirname, "..", "firebase-applet-config.json");
    if (!fs.existsSync(configPath)) return null;
    const raw = JSON.parse(fs.readFileSync(configPath, "utf8")) as { projectId?: unknown };
    if (
      typeof raw.projectId === "string" &&
      raw.projectId.trim() &&
      raw.projectId.trim() !== "remixed-project-id"
    ) {
      cachedProjectId = raw.projectId.trim();
      return cachedProjectId;
    }
  } catch {
    return null;
  }
  return null;
}

function getFirebaseAdminApp(): App {
  if (cachedApp) return cachedApp;
  const projectId = readFirebaseProjectId();
  if (!projectId) {
    throw new Error("Firebase projectId is not configured on the server.");
  }
  // Verifying ID tokens with verifyIdToken(token) requires only projectId (no IAM roles or service account key).
  cachedApp = getApps().length > 0 ? getApp() : initializeApp({ projectId });
  return cachedApp;
}

/**
 * Verifies a Firebase ID token from an Authorization Bearer header.
 * Returns the verified uid on success; throws on invalid/expired/missing tokens.
 */
export async function verifyFirebaseIdToken(token: string): Promise<{ uid: string }> {
  const clean = token.trim();
  if (!clean || clean.length < 20) {
    throw new Error("Invalid ID token.");
  }
  const app = getFirebaseAdminApp();
  const decoded = await getAuth(app).verifyIdToken(clean);
  if (!decoded.uid || typeof decoded.uid !== "string") {
    throw new Error("Verified token missing uid.");
  }
  return { uid: decoded.uid };
}
