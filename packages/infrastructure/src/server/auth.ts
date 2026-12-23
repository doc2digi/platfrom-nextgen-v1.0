import express from "express";
import { timeStage } from './requestTiming';
import { assertAccountActive, AccountAccessError } from './accountStatus';
import { adminAuth, getAuthRuntimeConfig, validateAuthSetupOrThrow } from "./firebaseRuntime";

export async function requireAuthenticatedUid(req: express.Request): Promise<string> {
  return (await requireAuthenticatedUser(req)).uid;
}

export async function requireAuthenticatedUser(req: express.Request): Promise<{ uid: string; email?: string; displayName?: string }> {
  const header = req.headers.authorization || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  const idToken = match?.[1];

  if (!idToken) {
    throw new Error("MISSING_AUTH_TOKEN");
  }

  const decoded = await timeStage('auth_verify_revocation', () => adminAuth.verifyIdToken(idToken, true));
  if (!decoded?.uid) {
    throw new Error("INVALID_AUTH_TOKEN");
  }

  (req as express.Request & { auditActor?: { uid: string; email?: string } }).auditActor = { uid: decoded.uid, email: decoded.email };

  if (decoded.firebase?.sign_in_provider === 'password') throw new Error('PASSWORD_AUTH_DISABLED');
  if (decoded.email_verified !== true) throw new Error('EMAIL_VERIFICATION_REQUIRED');
  await timeStage('auth_account_status', () => assertAccountActive(decoded.uid));

  return { uid: decoded.uid, email: typeof decoded.email === "string" ? decoded.email : undefined, displayName: typeof decoded.name === 'string' ? decoded.name : undefined };
}

export function isAuthTokenError(err: any): boolean {
  if (err instanceof AccountAccessError) return true;
  return err?.message === "MISSING_AUTH_TOKEN" || err?.message === "INVALID_AUTH_TOKEN" || err?.message === "PASSWORD_AUTH_DISABLED" || err?.message === "EMAIL_VERIFICATION_REQUIRED";
}

export function authErrorStatus(error: unknown): number {
  return error instanceof AccountAccessError ? 403 : 401;
}

export function registerAuthHealthRoute(app: express.Express) {
  app.get("/api/auth-health", async (req, res) => {
    const authConfig = getAuthRuntimeConfig();
    const verifyToken = String(req.query.verifyToken || "").toLowerCase() === "true";

    try {
      validateAuthSetupOrThrow();
      let verifiedUid: string | null = null;

      if (verifyToken) {
        verifiedUid = await requireAuthenticatedUid(req);
      }

      return res.json({
        status: "ok",
        authReady: true,
        tokenCheckRequested: verifyToken,
        tokenVerified: verifyToken,
        verifiedUid,
        projectId: authConfig.projectId,
        hasGoogleApplicationCredentials: authConfig.hasGoogleApplicationCredentials,
        checkedAt: new Date().toISOString(),
      });
    } catch (err: any) {
      return res.status(isAuthTokenError(err) ? authErrorStatus(err) : 500).json({
        status: isAuthTokenError(err) ? "unauthorized" : "error",
        authReady: false,
        tokenCheckRequested: verifyToken,
        tokenVerified: false,
        verifiedUid: null,
        projectId: authConfig.projectId || null,
        hasGoogleApplicationCredentials: authConfig.hasGoogleApplicationCredentials,
        error: isAuthTokenError(err)
          ? "A valid Firebase ID token is required when verifyToken=true."
          : err.message || "Firebase Admin auth is not ready",
        checkedAt: new Date().toISOString(),
      });
    }
  });
}
