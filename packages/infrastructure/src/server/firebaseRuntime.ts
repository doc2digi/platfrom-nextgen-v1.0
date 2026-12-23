import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { initializeApp as initializeFirebaseApp, getApps as getFirebaseApps, getApp as getFirebaseApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import { applicationDefault, cert, initializeApp as initializeAdminApp, getApps as getAdminApps } from "firebase-admin/app";
import { getAuth as getAdminAuth } from "firebase-admin/auth";
import { getFirestore as getAdminFirestore } from "firebase-admin/firestore";
import firebaseConfigJson from "../../../../firebase-applet-config.json";

const emulatorProject = process.env.GCLOUD_PROJECT || '';
const loopback = /^(localhost|127\.0\.0\.1):\d+$/;
const localDemo = process.env.NODE_ENV !== 'production' && emulatorProject.startsWith('demo-') &&
  loopback.test(process.env.FIRESTORE_EMULATOR_HOST || '') && loopback.test(process.env.FIREBASE_AUTH_EMULATOR_HOST || '');
const firebaseConfig = {
  ...firebaseConfigJson,
  projectId: localDemo ? emulatorProject : firebaseConfigJson.projectId,
  firestoreDatabaseId: process.env.COGVERSE_PRODUCT === 'academy' ? 'academy' : (firebaseConfigJson as Record<string, any>).firestoreDatabaseId,
};

function normalizePrivateKey(value: unknown): unknown {
  return typeof value === "string" ? value.replace(/\\n/g, "\n") : value;
}

function parseServiceAccountJson(value: string): Record<string, unknown> {
  const parsed = JSON.parse(value) as Record<string, unknown>;
  return {
    ...parsed,
    private_key: normalizePrivateKey(parsed.private_key),
  };
}

function loadServiceAccount(): Record<string, unknown> | null {
  const inlineJson = process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON?.trim();
  if (inlineJson) {
    return parseServiceAccountJson(inlineJson);
  }

  const explicitPath = process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
  const candidatePaths = [
    explicitPath,
    path.join(process.cwd(), "vidinteract-service-account.json"),
  ].filter(Boolean) as string[];

  for (const candidatePath of candidatePaths) {
    const resolvedPath = path.resolve(candidatePath);
    if (!existsSync(resolvedPath)) continue;

    return parseServiceAccountJson(readFileSync(resolvedPath, "utf8"));
  }

  return null;
}

const serviceAccount = localDemo ? null : loadServiceAccount();
const firebaseApp = !getFirebaseApps().length ? initializeFirebaseApp(firebaseConfig) : getFirebaseApp();
const adminApp = !getAdminApps().length
  ? initializeAdminApp(
      serviceAccount
        ? {
            credential: cert(serviceAccount),
            projectId: String(serviceAccount.project_id || firebaseConfig.projectId),
          }
        : {
            credential: applicationDefault(),
            projectId: firebaseConfig.projectId,
          },
    )
  : getAdminApps()[0];

export const adminAuth = getAdminAuth(adminApp);
export const adminFirestore = firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== "(default)"
  ? getAdminFirestore(adminApp, firebaseConfig.firestoreDatabaseId)
  : getAdminFirestore(adminApp);
// API traces can be placed in a dedicated Firestore database in production.
// When no database is configured they still remain isolated from audit events
// in their own collection in the application's existing database.
const apiTraceDatabaseId = String(process.env.API_TRACE_FIRESTORE_DATABASE_ID || "").trim();
export const apiTraceFirestore = apiTraceDatabaseId && apiTraceDatabaseId !== "(default)"
  ? getAdminFirestore(adminApp, apiTraceDatabaseId)
  : adminFirestore;
export const firestore = getFirestore(
  firebaseApp,
  firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== "(default)"
    ? firebaseConfig.firestoreDatabaseId
    : undefined,
);

export function getAuthRuntimeConfig() {
  const projectId = firebaseConfig.projectId || process.env.GOOGLE_CLOUD_PROJECT || process.env.GCLOUD_PROJECT;
  return {
    projectId: String(projectId || "").trim(),
    hasGoogleApplicationCredentials: Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS),
    hasServiceAccountJson: Boolean(serviceAccount),
  };
}

export function validateAuthSetupOrThrow() {
  const authConfig = getAuthRuntimeConfig();

  if (!authConfig.projectId) {
    throw new Error(
      "Firebase Admin auth is not configured: missing projectId in firebase config or GOOGLE_CLOUD_PROJECT/GCLOUD_PROJECT.",
    );
  }

  if (!localDemo && !authConfig.hasServiceAccountJson && !authConfig.hasGoogleApplicationCredentials) {
    throw new Error(
      "Firebase Admin auth is not configured: set FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON or GOOGLE_APPLICATION_CREDENTIALS.",
    );
  }
}
