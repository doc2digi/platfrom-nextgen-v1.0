import { timeStage } from './requestTiming';
import { resolveActiveOrganizationMembership } from './organizationAccess';
import { assertAccountActive, AccountAccessError } from './accountStatus';
import type { Request, Response, NextFunction } from "express";
import { adminAuth, adminFirestore } from "./firebaseRuntime";
import type { AccountRole } from "../../../domain/src/auth/accountAccess";

export type UserRole = AccountRole;

async function hasPlatformSupportAccess(email?: string): Promise<boolean> {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail) return false;
  const snapshot = await adminFirestore.collection('platformStaff').where('email', '==', normalizedEmail).limit(1).get();
  return snapshot.docs.some((document) => document.data()?.role === 'platform_support' && document.data()?.status === 'active');
}


function hasPlatformAccess(email?: string): boolean {
  const allowed = String((process.env.COGVERSE_PRODUCT === 'academy' ? process.env.ACADEMY_PLATFORM_ADMIN_EMAILS : process.env.PLATFORM_ADMIN_EMAILS) || '')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  return Boolean(email && allowed.includes(email.toLowerCase()));
}

export interface AuthenticatedUser {
  uid: string;
  email?: string;
  displayName?: string;
  role: UserRole;
  orgId?: string;
  isPlatformAdmin?: boolean;
  isPlatformSupport?: boolean;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
  // Resolved only after this request passes revocation, suspension and membership checks.
  accountResolution?: { role: AccountRole; orgId?: string };
  accountProfile?: Record<string, any> | null;
}

/**
 * Server-Side Authentication & Role Resolver Middleware.
 * Decodes the Bearer token / header and guarantees strict server-side validation.
 */
export async function authenticateServerUser(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  const authHeader = req.headers.authorization;
  const simulatedRoleHeader = req.headers["x-user-role"] as string | undefined;
  const simulatedUidHeader = req.headers["x-user-uid"] as string | undefined;
  const simulatedEmailHeader = req.headers["x-user-email"] as string | undefined;
  const simulatedOrgIdHeader = req.headers["x-org-id"] as string | undefined;

  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.substring(7);
    let decoded: Awaited<ReturnType<typeof adminAuth.verifyIdToken>>;

    try {
      decoded = await timeStage('auth_verify_revocation', () => adminAuth.verifyIdToken(token, true));
    } catch (error) {
      console.warn('Firebase ID token verification failed:', error instanceof Error ? error.message : error);
      return res.status(401).json({
        error: "Unauthorized",
        message: "A valid Firebase ID token is required.",
      });
    }
    (req as AuthenticatedRequest & { auditActor?: { uid: string; email?: string } }).auditActor = { uid: decoded.uid, email: decoded.email };
    let profile: Record<string, any> | undefined;
    try { profile = (await timeStage('auth_profile', () => adminFirestore.collection('users').doc(decoded.uid).get())).data(); }
    catch (error) {
      if (process.env.COGVERSE_PRODUCT === 'academy' && (error as { code?: number })?.code === 5) {
        return res.status(503).json({ message: 'The Academy database is unavailable. Contact your administrator.' });
      }
      return res.status(503).json({ message: 'Unable to check account access. Please try again.' });
    }
    req.accountProfile = profile || null;
    if (decoded.firebase?.sign_in_provider === 'password') return res.status(401).json({ error: 'PASSWORD_AUTH_DISABLED', message: 'VLearn uses passwordless sign-in. Request an email code.' });
    if (decoded.email_verified !== true) return res.status(401).json({ error: 'EMAIL_VERIFICATION_REQUIRED', message: 'Verify your email to sign in.' });
    try { await timeStage('auth_account_status', () => assertAccountActive(decoded.uid, profile)); }
    catch (error) {
      if (error instanceof AccountAccessError) return res.status(403).json({ error: error.message, message: 'Account or organization access is suspended. Contact your administrator.' });
      return res.status(503).json({ message: 'Unable to check account access. Please try again.' });
    }
    // Identity claims are shared across products; application authority is not.
    const roleClaim = profile?.accountRole;
    const persona = profile?.persona;
    const isPlatformAdmin = roleClaim === 'platform_admin' || hasPlatformAccess(decoded.email);
    let isPlatformSupport = false;
    let activeMembership: Awaited<ReturnType<typeof resolveActiveOrganizationMembership>> = null;
    // Platform admins are already fully identified by the signed claim or
    // allow-list. Avoid the platformStaff Firestore lookup for them.
    if (!isPlatformAdmin) {
      try {
        [isPlatformSupport, activeMembership] = await Promise.all([
          timeStage('auth_support', () => process.env.COGVERSE_PRODUCT === 'academy' ? Promise.resolve(false) : hasPlatformSupportAccess(decoded.email)).catch(error => {
            console.warn('Unable to resolve platform support access:', error instanceof Error ? error.message : error);
            return false;
          }),
          timeStage('auth_membership', () => resolveActiveOrganizationMembership({ uid: decoded.uid, email: decoded.email, orgId: profile?.orgId })),
        ]);
      } catch (error) {
        if (error instanceof AccountAccessError) return res.status(403).json({ error: error.message, message: 'Organization access is suspended. Contact your administrator.' });
        console.warn('Unable to resolve organization membership:', error instanceof Error ? error.message : error);
        return res.status(503).json({ message: 'Unable to check organization access. Please try again.' });
      }
    }
    isPlatformSupport = isPlatformSupport || roleClaim === 'platform_support';
    const hasOrganizationScope = Boolean(activeMembership);
    const determinedRole: UserRole = isPlatformAdmin
      ? 'platform_admin'
      : isPlatformSupport
        ? 'platform_support'
        : hasOrganizationScope
          ? activeMembership!.role
          : roleClaim === 'individual_learner' || (process.env.COGVERSE_PRODUCT === 'academy' ? roleClaim !== 'individual_creator' : persona === 'student')
            ? 'individual_learner'
            : 'individual_creator';
    req.user = {
      uid: decoded.uid,
      email: decoded.email,
      displayName: String(profile?.displayName || profile?.name || decoded.name || '').trim() || undefined,
      role: determinedRole,
      // Organization scope is derived from the server-maintained membership index.
      orgId: activeMembership?.orgId,
      isPlatformAdmin,
      isPlatformSupport,
    };
    const learner = determinedRole === 'individual_learner' || (process.env.COGVERSE_PRODUCT !== 'academy' && profile?.accountScope !== 'organization' && (profile?.persona === 'student' || profile?.accountRole === 'individual_learner'));
    req.accountResolution = { role: determinedRole.startsWith('individual_') ? (learner ? 'individual_learner' : 'individual_creator') : determinedRole, orgId: determinedRole.startsWith('platform_') ? undefined : activeMembership?.orgId };
    return next();
  }

  if (process.env.COGVERSE_PRODUCT !== 'academy' && ['development', 'test'].includes(String(process.env.NODE_ENV || '').toLowerCase()) && (simulatedUidHeader || simulatedRoleHeader)) {
    const validRoles: UserRole[] = ["platform_admin", "platform_support", "organization_admin", "organization_creator", "organization_support", "organization_learner", "individual_creator", "individual_learner"];
    const role: UserRole = validRoles.includes(simulatedRoleHeader as UserRole)
      ? (simulatedRoleHeader as UserRole)
      : "individual_creator";

    req.user = {
      uid: simulatedUidHeader || "user-creator-default",
      email: simulatedEmailHeader || "creator@vlearn.studio",
      displayName: simulatedEmailHeader?.split("@")[0] || "Educator",
      role,
      orgId: simulatedOrgIdHeader || "org-university-stanford",
        isPlatformAdmin: simulatedRoleHeader === "platform_admin",
        isPlatformSupport: simulatedRoleHeader === "platform_support",
    };
    return next();
  }

  return res.status(401).json({
    error: "Unauthorized",
    message: "Authentication is required to access this resource.",
  });
}

/**
 * Server RBAC Guard: Requires specific roles (e.g., admin or creator)
 */
export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        error: "Unauthorized",
        message: "Server authentication is required to access this resource.",
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: "Forbidden",
        message: `Access denied. Role '${req.user.role}' does not have permission for this action. Required: [${allowedRoles.join(", ")}].`,
      });
    }

    next();
  };
}
