import { invitationCandidates } from './invitationDiscovery';
import { AccountAccessError } from './accountStatus';
import { getActiveOrganizationMembership, resolveActiveOrganizationMembership } from './organizationAccess';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import type { Express, Response } from "express";
import { authenticateServerUser, type AuthenticatedRequest } from "./rbacMiddleware";
import { adminAuth, adminFirestore } from "./firebaseRuntime";
import { sendInvitationWelcome } from './accountWelcome';
import { organizationInviteEmail, sendEmail } from "./emailTemplates";

export interface ServerOrganization {
  id: string;
  name: string;
  slug: string;
  type: "higher_ed" | "tutoring_agency" | "corporate" | "individual";
  allowedDomains: string[];
  creatorTitle: string;
  learnerTitle: string;
  adminEmail: string;
  adminName?: string;
  branding: {
    orgName: string;
    logoUrl?: string;
    primaryColor: string;
    supportEmail?: string;
  };
  ltiConfig: {
    enabled: boolean;
    clientId: string;
    deploymentId: string;
    issuerUrl: string;
    keysetUrl: string;
    gradeSyncEnabled: boolean;
  };
  webhookConfig: {
    enabled: boolean;
    webhookUrl: string;
    secretKey: string;
    events: string[];
  };
  stats: {
    activeInstructors: number;
    activeStudents: number;
    totalLessons: number;
    completedQuizzes: number;
  };
  createdAt: number;
  updatedAt: number;
}

export interface OrgMember {
  id: string;
  orgId: string;
  email: string;
  name: string;
  role:
    | "organization_admin"
    | "organization_creator"
    | "organization_support"
    | "organization_learner";
  status: "active" | "invited" | "suspended" | "revoked" | "expired";
  department?: string;
  joinedAt: number;
  creditAllocation?: number;
  creditUsed?: number;
  invitedByUid?: string;
  invitedByEmail?: string;
  invitationTokenHash?: string;
  invitationExpiresAt?: number;
  invitationDeliveryStatus?: "pending" | "sent" | "failed";
  invitationDeliveryAttempts?: number;
  invitationLastSentAt?: number;
  invitationRevokedAt?: number;
}

const ORGANIZATIONS_COLLECTION = "organizations";
const MEMBERS_COLLECTION = "members";
const USERS_COLLECTION = "users";
const TENANT_CONTROLS_COLLECTION = "platformTenantControls";
const ORGANIZATION_INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function createOrganizationInviteToken() {
  const token = randomBytes(32).toString("base64url");
  return {
    token,
    hash: createHash("sha256").update(token).digest("hex"),
    expiresAt: Date.now() + ORGANIZATION_INVITE_TTL_MS,
  };
}

function tokenMatches(token: string, hash: string | undefined) {
  if (!token || !hash) return false;
  const candidate = Buffer.from(
    createHash("sha256").update(token).digest("hex"),
  );
  const expected = Buffer.from(hash);
  return (
    candidate.length === expected.length && timingSafeEqual(candidate, expected)
  );
}

function invitationUrl(req: AuthenticatedRequest, token: string) {
  return `${appOrigin(req)}/auth/sign-in?organizationInvite=${encodeURIComponent(token)}`;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function cleanDomains(value: unknown): string[] {
  const domains = Array.isArray(value) ? value : String(value || "").split(",");
  return domains
    .map((domain) => String(domain).trim().toLowerCase())
    .filter(Boolean);
}

function safeType(value: unknown): ServerOrganization["type"] {
  return ["higher_ed", "tutoring_agency", "corporate", "individual"].includes(
    String(value),
  )
    ? (value as ServerOrganization["type"])
    : "higher_ed";
}

function safeRole(value: unknown): OrgMember["role"] {
  return [
    "organization_admin",
    "organization_creator",
    "organization_support",
    "organization_learner",
  ].includes(String(value))
    ? (value as OrgMember["role"])
    : "organization_creator";
}

function defaultStats(): ServerOrganization["stats"] {
  return {
    activeInstructors: 1,
    activeStudents: 0,
    totalLessons: 0,
    completedQuizzes: 0,
  };
}

function organizationRef(orgId: string) {
  return adminFirestore.collection(ORGANIZATIONS_COLLECTION).doc(orgId);
}

function membersRef(orgId: string) {
  return organizationRef(orgId).collection(MEMBERS_COLLECTION);
}

function hasPlatformAccess(email?: string): boolean {
  const allowed = String(process.env.PLATFORM_ADMIN_EMAILS || "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  return Boolean(email && allowed.includes(email.toLowerCase()));
}

function appOrigin(req: AuthenticatedRequest): string {
  const configured = String(process.env.APP_ORIGIN || "")
    .trim()
    .replace(/\/$/, "");
  return configured || `${req.protocol}://${req.get("host")}`;
}

async function sendOrganizationInviteEmail(input: {
  orgId: string;
  email: string;
  name: string;
  organizationName: string;
  role: OrgMember["role"];
  signInUrl: string;
}): Promise<void> {
  if (await sendInvitationWelcome({ email: input.email, name: input.name, role: input.role, orgId: input.orgId, invitationScope: `organization:${input.orgId}`, signInUrl: input.signInUrl })) return;
  await sendEmail({ ...organizationInviteEmail(input), to: input.email });
}

async function canManageOrganization(orgId: string, req: AuthenticatedRequest): Promise<boolean> {
  return canOperateInOrganization(orgId, req, ['organization_admin']);
}

async function canOperateInOrganization(orgId: string, req: AuthenticatedRequest, allowedRoles: OrgMember['role'][]): Promise<boolean> {
  if (req.user?.isPlatformAdmin || hasPlatformAccess(req.user?.email)) return true;
  const member = await getActiveOrganizationMembership(orgId, req.user || {});
  return Boolean(member && allowedRoles.includes(member.role as OrgMember['role']));
}

async function canAccessOrganization(orgId: string, req: AuthenticatedRequest): Promise<boolean> {
  if (req.user?.isPlatformAdmin || hasPlatformAccess(req.user?.email)) return true;
  return Boolean(await getActiveOrganizationMembership(orgId, req.user || {}));
}

export function registerOrgRoutes(app: Express) {
  app.use("/api/org", authenticateServerUser);

  app.get(
    "/api/org/invitations/pending",
    async (req: AuthenticatedRequest, res: Response) => {
      const email = String(req.user?.email || "")
        .trim()
        .toLowerCase();
      if (!email) return res.json({ invitation: null });
      res.setHeader('Cache-Control', 'no-store');
      const openedToken = typeof req.headers?.['x-organization-invite-token'] === 'string'
        ? req.headers['x-organization-invite-token'].trim() : '';
      const candidates = await invitationCandidates(email);
      const matches = await Promise.all(
        candidates.map(async ({ organization, members }) => {
          if (!organization.exists || organization.data()?.archivedAt) return null;
          const now = Date.now();
          for (const stale of members.docs.filter(document => document.data()?.status === "invited" && Number(document.data()?.invitationExpiresAt || 0) <= now)) {
            await adminFirestore.runTransaction(async transaction => {
              const current = await transaction.get(stale.ref);
              if (current.data()?.status === "invited" && Number(current.data()?.invitationExpiresAt || 0) <= Date.now())
                transaction.update(stale.ref, { status: "expired", invitationTokenHash: "", updatedAt: Date.now() });
            });
          }
          const member = members.docs.filter(document => document.data()?.status === "invited" &&
            Number(document.data()?.invitationExpiresAt || 0) > now &&
            (!openedToken || tokenMatches(openedToken, document.data()?.invitationTokenHash)))
            .sort((left, right) => Number(right.data()?.invitationExpiresAt || 0) - Number(left.data()?.invitationExpiresAt || 0))[0] ||
            (openedToken ? members.docs.find(document => document.data()?.status === 'active' && document.data()?.acceptedByUid === req.user?.uid && tokenMatches(openedToken, document.data()?.acceptedInvitationTokenHash)) : undefined);
          const wasAccepted = member?.data()?.status === 'active';
          if (wasAccepted && !(await getActiveOrganizationMembership(organization.id, req.user!))) return null;
          return member && (wasAccepted || member.data()?.status === "invited")
            ? {
                memberId: member.id,
                status: wasAccepted ? 'accepted' : 'invited',
                orgId: organization.id,
                organizationName:
                  organization.data()?.name || "your organization",
                role: member.data()?.role || "organization_learner",
                expiresAt: Number(member.data()?.invitationExpiresAt || 0),
              }
            : null;
        }),
      );
      return res.json({ invitation: matches.find(Boolean) || null });
    },
  );

  app.post("/api/org/invitations/:orgId/accept", async (req: AuthenticatedRequest, res: Response) => {
    try {
      const email = String(req.user?.email || "").trim().toLowerCase();
      const orgId = String(req.params.orgId || "");
      const token = String(req.body?.token || "").trim();
      if (!email || !orgId) return res.status(400).json({ error: "INVALID_INVITATION" });
      const uid = req.user!.uid;
      const profileRef = adminFirestore.collection(USERS_COLLECTION).doc(uid);
      const accessRef = organizationRef(orgId).collection("memberAccess").doc(uid);
      const finish = async (role: string, alreadyAccepted: boolean) => {
        const user = await adminAuth.getUser(uid);
        await adminAuth.setCustomUserClaims(uid, { ...user.customClaims, role, orgId, persona: role === "organization_learner" ? "student" : "educator" });
        return res.json({ success: true, orgId, role, alreadyAccepted });
      };
      const profile = (await profileRef.get()).data();
      if (profile?.accountScope === "organization" && profile.orgId && profile.orgId !== orgId) {
        return res.status(409).json({ error: "ALREADY_IN_ORGANIZATION", message: "You already belong to another organization." });
      }
      const active = await getActiveOrganizationMembership(orgId, req.user!);
      if (active) return await finish(active.role, true);
      const candidates = await membersRef(orgId).where("email", "==", email).get();
      const pending = candidates.docs.filter(document => document.data()?.status === "invited");
      const member = pending.find(document => tokenMatches(token, document.data()?.invitationTokenHash) && Number(document.data()?.invitationExpiresAt || 0) > Date.now())
        || pending.find(document => tokenMatches(token, document.data()?.invitationTokenHash)) || pending[0];
      if (!member) return res.status(404).json({ error: "INVITATION_NOT_FOUND", message: "This invitation is no longer available." });
      const result = await adminFirestore.runTransaction(async transaction => {
        const [organization, roster, control, currentMember, currentProfile, access] = await Promise.all([
          transaction.get(organizationRef(orgId)), transaction.get(membersRef(orgId)),
          transaction.get(adminFirestore.collection(TENANT_CONTROLS_COLLECTION).doc(orgId)),
          transaction.get(member.ref), transaction.get(profileRef), transaction.get(accessRef),
        ]);
        if (!organization.exists || organization.data()?.archivedAt) throw new Error("ORG_NOT_FOUND");
        if (control.data()?.status === "suspended") throw new AccountAccessError("TENANT_SUSPENDED");
        if (currentProfile.data()?.accessStatus === "suspended") throw new AccountAccessError("ACCOUNT_SUSPENDED");
        if (currentProfile.data()?.accountScope === "organization" && currentProfile.data()?.orgId && currentProfile.data()?.orgId !== orgId) throw new Error("ALREADY_IN_ORGANIZATION");
        const data = currentMember.data();
        if (!data || data.email?.toLowerCase() !== email) throw new Error("INVITATION_NOT_FOUND");
        if (data.status === "active" && data.acceptedByUid === uid && access.data()?.status === "active" && access.data()?.orgId === orgId) {
          return { role: String(data.role), alreadyAccepted: true };
        }
        if (data.status !== "invited") throw new Error("INVITATION_NOT_FOUND");
        if (!data.invitationExpiresAt || data.invitationExpiresAt <= Date.now()) throw new Error("INVITATION_EXPIRED");
        if (!tokenMatches(token, data.invitationTokenHash)) throw new Error("INVALID_INVITATION_TOKEN");
        const seatLimit = control.data()?.seatLimit;
        const occupied = roster.docs.filter(document => ["active", "invited"].includes(String(document.data()?.status))).length;
        if (typeof seatLimit === "number" && occupied > seatLimit) throw new Error("SEAT_LIMIT_REACHED");
        const role = String(data.role || "organization_learner");
        transaction.update(member.ref, { status: "active", joinedAt: Date.now(), invitationTokenHash: "", acceptedInvitationTokenHash: data.invitationTokenHash, acceptedByUid: uid });
        transaction.set(profileRef, { accountScope: "organization", accountRole: role, orgId, persona: role === "organization_learner" ? "student" : "educator", onboardingCompleted: true, pendingMembership: null }, { merge: true });
        transaction.set(accessRef, { uid, orgId, status: "active", updatedAt: Date.now() }, { merge: true });
        return { role, alreadyAccepted: false };
      });
      return await finish(result.role, result.alreadyAccepted);
    } catch (error: any) {
      const code = String(error?.message || "INVITATION_ACCEPT_FAILED");
      const statuses: Record<string, number> = { INVITATION_EXPIRED: 410, INVALID_INVITATION_TOKEN: 403, INVITATION_NOT_FOUND: 404, ORG_NOT_FOUND: 404, ALREADY_IN_ORGANIZATION: 409, SEAT_LIMIT_REACHED: 409 };
      const status = error instanceof AccountAccessError ? 403 : statuses[code] || 503;
      return res.status(status).json({ error: status === 503 ? "INVITATION_ACCEPT_FAILED" : code, message: status === 503 ? "Unable to finish invitation acceptance. Retry safely; your membership may already be active." : "This invitation cannot be accepted. Check your access or request a new invitation." });
    }
  });

  /**
   * 1. POST /api/org/onboard
   * Creates and registers a new organization tenant in the platform
   */
  app.post(
    "/api/org/onboard",
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const {
          name,
          slug,
          type,
          allowedDomains,
          creatorTitle,
          learnerTitle,
          adminEmail,
          adminName,
          branding,
          ltiConfig,
          webhookConfig,
        } = req.body;

        if (!name || !type) {
          return res
            .status(400)
            .json({ error: "Missing organization name or type" });
        }

        const uid = req.user?.uid;
        const key = String(req.headers["idempotency-key"] || "");
        if (!uid || !/^[a-zA-Z0-9_-]{8,128}$/.test(key))
          return res.status(400).json({ error: "INVALID_IDEMPOTENCY_KEY", message: "A workspace creation retry key is required." });
        const canonical = (value: any): any => Array.isArray(value) ? value.map(canonical)
          : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map(k => [k, canonical(value[k])])) : value;
        const requestHash = createHash("sha256").update(JSON.stringify(canonical(req.body))).digest("hex");
        const operationRef = adminFirestore.collection("organizationOnboardingRequests")
          .doc(createHash("sha256").update(`${uid}:${key}`).digest("hex"));
        const previous = await operationRef.get();
        if (previous.exists && previous.data()?.requestHash !== requestHash)
          return res.status(409).json({ error: "IDEMPOTENCY_KEY_CONFLICT", message: "This creation key was already used with different workspace details." });
        const orgType = safeType(type);
        const normalizedSlug = slugify(slug || name);
        const now = Date.now();
        let orgId = `org-${orgType.replace("_", "-")}-${normalizedSlug.slice(0, 16)}-${randomUUID().slice(0, 8)}`;
        const ownerEmail = String(adminEmail || req.user?.email || "")
          .trim()
          .toLowerCase();
        const ownerName =
          String(adminName || "").trim() ||
          (ownerEmail ===
          String(req.user?.email || "")
            .trim()
            .toLowerCase()
            ? String(req.user?.displayName || "").trim()
            : ownerEmail.split("@")[0]) ||
          "Organization Administrator";

        if (
          req.user?.email &&
          ownerEmail !== req.user.email.trim().toLowerCase() &&
          !req.user.isPlatformAdmin &&
          !hasPlatformAccess(req.user.email)
        ) {
          return res.status(403).json({
            error: "FORBIDDEN",
            message:
              "The organization administrator email must match the signed-in account.",
          });
        }

        if (!ownerEmail || !ownerEmail.includes("@")) {
          return res
            .status(400)
            .json({ error: "Valid admin email is required" });
        }
        if (hasPlatformAccess(ownerEmail)) {
          return res.status(400).json({
            error: "PLATFORM_ADMIN_CANNOT_BE_ORG_MEMBER",
            message:
              "A platform administrator cannot be assigned as an organization administrator. Use a separate organization admin email.",
          });
        }
        const existingAdminProfiles = await adminFirestore
          .collection(USERS_COLLECTION)
          .where("email", "==", ownerEmail)
          .limit(1)
          .get();
        if (
          (req.user?.isPlatformAdmin || hasPlatformAccess(req.user?.email)) &&
          !previous.exists && !existingAdminProfiles.empty
        ) {
          const existingProfile = existingAdminProfiles.docs[0].data();
          return res.status(409).json({
            error: "ADMIN_EMAIL_ALREADY_REGISTERED",
            message:
              existingProfile.accountScope === "organization"
                ? "This email already belongs to an organization account and cannot be assigned to another organization."
                : "This email already belongs to a personal VLearn account. Use a different organization administrator email.",
          });
        }

        let newOrg: ServerOrganization = {
          id: orgId,
          name: String(name).trim(),
          slug: normalizedSlug,
          type: orgType,
          allowedDomains: cleanDomains(allowedDomains),
          creatorTitle:
            creatorTitle ||
            (orgType === "higher_ed"
              ? "Professor / Faculty"
              : "Instructor / Tutor"),
          learnerTitle:
            learnerTitle || (orgType === "higher_ed" ? "Student" : "Tutee"),
          adminEmail: ownerEmail,
          adminName: ownerName,
          branding: {
            orgName: branding?.orgName || name,
            logoUrl: branding?.logoUrl || "",
            primaryColor:
              branding?.primaryColor ||
              (orgType === "higher_ed" ? "#8c1515" : "#3b82f6"),
            supportEmail: branding?.supportEmail || ownerEmail,
          },
          ltiConfig: {
            enabled: Boolean(ltiConfig?.enabled ?? orgType === "higher_ed"),
            clientId: ltiConfig?.clientId || `lti-${Date.now().toString(36)}`,
            deploymentId: ltiConfig?.deploymentId || "dep-main",
            issuerUrl: ltiConfig?.issuerUrl || "",
            keysetUrl: ltiConfig?.keysetUrl || "",
            gradeSyncEnabled: Boolean(ltiConfig?.gradeSyncEnabled ?? false),
          },
          webhookConfig: {
            enabled: Boolean(
              webhookConfig?.enabled ?? orgType === "tutoring_agency",
            ),
            webhookUrl: webhookConfig?.webhookUrl || "",
            secretKey:
              webhookConfig?.secretKey ||
              `whsec_${randomUUID().replaceAll("-", "")}`,
            events: webhookConfig?.events || [
              "session.completed",
              "grade.updated",
            ],
          },
          stats: defaultStats(),
          createdAt: now,
          updatedAt: now,
        };

        const administratorInvite = createOrganizationInviteToken();
        let adminMember: OrgMember = {
          id: `mem-${randomUUID().replaceAll("-", "")}`,
          orgId,
          email: ownerEmail,
          name: ownerName,
          role: "organization_admin",
          // Platform admins create tenants but must not become tenant admins.
          // The nominated administrator receives the invitation and is promoted
          // only after explicitly accepting it.
          status:
            (req.user?.isPlatformAdmin || hasPlatformAccess(req.user?.email)) &&
            ownerEmail !==
              String(req.user?.email || "")
                .trim()
                .toLowerCase()
              ? "invited"
              : "active",
          department: "Administration",
          joinedAt: now,
          ...(req.user?.isPlatformAdmin || hasPlatformAccess(req.user?.email)
            ? {
                invitationTokenHash: administratorInvite.hash,
                invitationExpiresAt: administratorInvite.expiresAt,
                invitationDeliveryStatus: "pending" as const,
                invitationDeliveryAttempts: 0,
              }
            : {}),
        };

        let inviteToken = administratorInvite.token;
        await adminFirestore.runTransaction(async (transaction) => {
          const operation = await transaction.get(operationRef);
          if (operation.exists) {
            const saved = operation.data()!;
            if (saved.requestHash !== requestHash) throw Object.assign(new Error("This creation key was already used with different workspace details."), { status: 409 });
            const org = await transaction.get(organizationRef(saved.orgId));
            const member = await transaction.get(membersRef(saved.orgId).doc(saved.memberId));
            if (!org.exists || !member.exists) throw new Error("The created workspace requires recovery. Contact support.");
            newOrg = org.data() as ServerOrganization;
            adminMember = member.data() as OrgMember;
            orgId = saved.orgId;
            inviteToken = saved.inviteToken || "";
            return;
          }
          const profileRef = adminFirestore.collection(USERS_COLLECTION).doc(uid);
          const profile = await transaction.get(profileRef);
          if (profile.data()?.accessStatus === "suspended")
            throw Object.assign(new Error("This account is suspended."), { status: 403 });
          if (adminMember.status === "active" && profile.data()?.orgId)
            throw Object.assign(new Error("This account already belongs to a workspace. Open your existing workspace."), { status: 409 });
          transaction.set(organizationRef(orgId), newOrg);
          transaction.set(membersRef(orgId).doc(adminMember.id), adminMember);
          transaction.set(operationRef, { actorUid: uid, requestHash, orgId, memberId: adminMember.id,
            createdAt: now, claimsStatus: adminMember.status === "active" ? "pending" : "not_required",
            ...(adminMember.status === "invited" ? { inviteToken } : {}) });
          if (adminMember.status === "active") {
            transaction.set(organizationRef(orgId).collection("memberAccess").doc(uid),
              { uid, orgId, status: "active", updatedAt: now });
            transaction.set(profileRef, { accountScope: "organization", accountRole: "organization_admin",
              orgId, persona: "educator", onboardingCompleted: true, pendingMembership: null }, { merge: true });
          }
        });
        if (adminMember.status === "active" && !req.user?.isPlatformAdmin && !hasPlatformAccess(req.user?.email)) {
          const membership = await getActiveOrganizationMembership(orgId, { uid, email: req.user?.email });
          if (!membership) throw Object.assign(new Error("Workspace access is no longer active."), { status: 403 });
          try {
            const authUser = await adminAuth.getUser(uid);
            await adminAuth.setCustomUserClaims(uid, { ...authUser.customClaims,
              role: membership.role, orgId, persona: "educator" });
            await operationRef.set({ claimsStatus: "complete", reconciledAt: Date.now() }, { merge: true });
          } catch (error) {
            throw Object.assign(new Error("Workspace created, but account access could not be refreshed. Retry safely to finish setup."), { status: 503 });
          }
        }

        let emailSent = adminMember.invitationDeliveryStatus === "sent";
        if (
          adminMember.status === "invited" && !emailSent && inviteToken &&
          ownerEmail !==
            String(req.user?.email || "")
              .trim()
              .toLowerCase()
        ) {
          try {
            await sendOrganizationInviteEmail({
              orgId,
              email: ownerEmail,
              name: adminMember.name,
              organizationName: newOrg.name,
              role: "organization_admin",
              signInUrl: invitationUrl(req, inviteToken),
            });
            await membersRef(orgId)
              .doc(adminMember.id)
              .update({
                invitationDeliveryStatus: "sent",
                invitationDeliveryAttempts: 1,
                invitationLastSentAt: Date.now(),
              });
            await operationRef.set({ inviteToken: null }, { merge: true });
            emailSent = true;
          } catch (emailError) {
            await membersRef(orgId)
              .doc(adminMember.id)
              .update({
                invitationDeliveryStatus: "failed",
                invitationDeliveryAttempts: 1,
                invitationLastSentAt: Date.now(),
              });
            console.warn(
              "Organization administrator invitation email failed:",
              emailError,
            );
          }
        }

        return res.json({
          success: true,
          platformAdmin: Boolean(
            req.user?.isPlatformAdmin || hasPlatformAccess(req.user?.email),
          ),
          emailSent,
          message:
            "Organization onboarded successfully with isolated tenant workspace.",
          organization: newOrg,
        });
      } catch (error: any) {
        console.error("Organization onboarding failed:", error);
        return res.status(error?.status || 500).json({
          error: "ORG_ONBOARD_FAILED",
          message: error?.message || "Unable to onboard organization.",
        });
      }
    },
  );

  app.patch("/api/org/:orgId/lms-metadata", async (req: AuthenticatedRequest, res: Response) => {
    if (!(await canManageOrganization(req.params.orgId, req)))
      return res.status(403).json({ message: "Only organization administrators can edit LMS settings." });
    const metadata: Record<string, string> = {};
    for (const key of ["clientId", "deploymentId", "issuerUrl", "keysetUrl"]) {
      const value = req.body?.[key];
      if (typeof value !== "string" || value.trim().length > 2048)
        return res.status(400).json({ message: "Provide valid LMS metadata fields." });
      metadata[key] = value.trim();
    }
    for (const key of ["issuerUrl", "keysetUrl"]) {
      if (!metadata[key]) continue;
      try {
        const url = new URL(metadata[key]);
        if (url.protocol !== "https:" || url.username || url.password) throw new Error();
      } catch {
        return res.status(400).json({ message: "Issuer and JWKS URLs must use HTTPS without embedded credentials." });
      }
    }
    try {
      const ref = organizationRef(req.params.orgId);
      await ref.update({
        ...Object.fromEntries(Object.entries(metadata).map(([key, value]) => [`ltiConfig.${key}`, value])),
        updatedAt: Date.now(),
      });
      return res.json({ success: true, organization: (await ref.get()).data() });
    } catch {
      return res.status(500).json({ message: "Unable to save LMS settings. Try again." });
    }
  });

  app.patch(
    "/api/org/:orgId",
    async (req: AuthenticatedRequest, res: Response) => {
      const orgId = req.params.orgId;
      if (!(await canManageOrganization(orgId, req)))
        return res.status(403).json({
          error: "FORBIDDEN",
          message: "Only organization administrators can edit this workspace.",
        });
      const name = String(req.body?.name || "").trim();
      const allowedDomains = cleanDomains(req.body?.allowedDomains);
      if (!name || allowedDomains.length === 0)
        return res.status(400).json({
          error: "INVALID_ORGANIZATION",
          message: "A name and at least one approved domain are required.",
        });
      const ref = organizationRef(orgId);
      await ref.update({
        name,
        allowedDomains,
        creatorTitle: String(req.body?.creatorTitle || "Creator").trim(),
        learnerTitle: String(req.body?.learnerTitle || "Learner").trim(),
        branding: {
          ...(await ref.get()).data()?.branding,
          orgName: name,
          primaryColor: String(req.body?.primaryColor || "#fc7303"),
        },
        updatedAt: Date.now(),
      });
      return res.json({
        success: true,
        organization: (await ref.get()).data(),
      });
    },
  );

  app.patch(
    "/api/org/:orgId/entitlements",
    async (req: AuthenticatedRequest, res: Response) => {
      if (!(await canManageOrganization(req.params.orgId, req)))
        return res.status(403).json({
          error: "FORBIDDEN",
          message:
            "Only organization administrators can update seats and credits.",
        });
      const seatLimit = Number(req.body?.seatLimit);
      const creditAdjustment = Number(req.body?.creditAdjustment || 0);
      if (
        !Number.isInteger(seatLimit) ||
        seatLimit < 1 ||
        seatLimit > 1000000 ||
        !Number.isFinite(creditAdjustment)
      )
        return res.status(400).json({
          error: "INVALID_ENTITLEMENTS",
          message: "Provide a valid seat limit and credit adjustment.",
        });
      const ref = adminFirestore
        .collection("platformTenantControls")
        .doc(req.params.orgId);
      const existing = (await ref.get()).data() as
        | Record<string, unknown>
        | undefined;
      const balance = Math.max(
        0,
        Number(existing?.creditBalance || 0) + creditAdjustment,
      );
      await ref.set(
        {
          organizationId: req.params.orgId,
          status: existing?.status || "active",
          seatLimit,
          creditBalance: balance,
          creditsGranted:
            Number(existing?.creditsGranted || 0) +
            Math.max(0, creditAdjustment),
          creditsConsumed:
            Number(existing?.creditsConsumed || 0) +
            Math.max(0, -creditAdjustment),
          updatedAt: Date.now(),
          updatedBy: { uid: req.user!.uid, email: req.user!.email || "" },
        },
        { merge: true },
      );
      return res.json({ success: true, seatLimit, creditBalance: balance });
    },
  );

  app.get("/api/org/active", getActiveOrganization);

  app.get(
    "/api/org/:orgId",
    async (req: AuthenticatedRequest, res: Response) => {
      if (
        !req.user?.isPlatformAdmin &&
        !hasPlatformAccess(req.user?.email) &&
        !(await canAccessOrganization(req.params.orgId, req))
      )
        return res.status(403).json({ error: "FORBIDDEN" });
      const snapshot = await organizationRef(req.params.orgId).get();
      if (!snapshot.exists)
        return res.status(404).json({ error: "ORG_NOT_FOUND" });
      return res.json({ organization: snapshot.data() });
    },
  );

  app.delete(
    "/api/org/:orgId",
    async (req: AuthenticatedRequest, res: Response) => {
      const orgId = req.params.orgId;
      if (!(await canManageOrganization(orgId, req)))
        return res.status(403).json({
          error: "FORBIDDEN",
          message:
            "Only organization administrators can archive this workspace.",
        });
      const ref = organizationRef(orgId);
      const organization = await ref.get();
      if (!organization.exists)
        return res
          .status(404)
          .json({ error: "ORG_NOT_FOUND", message: "Organization not found." });
      if (
        String(req.body?.confirmName || "").trim() !==
        String(organization.data()?.name || "")
      )
        return res.status(400).json({
          error: "CONFIRMATION_REQUIRED",
          message: "Type the exact organization name to archive it.",
        });
      await ref.update({
        archivedAt: Date.now(),
        archivedBy: { uid: req.user!.uid, email: req.user!.email || "" },
        updatedAt: Date.now(),
      });
      return res.json({ success: true, message: "Organization archived." });
    },
  );

  /**
   * 2. GET /api/org/active
   * Returns active organization details for the current user
   */
  async function getActiveOrganization(
    req: AuthenticatedRequest,
    res: Response,
  ) {
    try {
      const requestedOrgId = String(
        req.query.orgId || req.user?.orgId || "",
      ).trim();
      const userEmail = String(req.user?.email || "")
        .trim()
        .toLowerCase();

      if (requestedOrgId) {
        if (!(await canAccessOrganization(requestedOrgId, req))) {
          return res.status(403).json({
            error: "FORBIDDEN",
            message: "You do not have access to this organization.",
          });
        }
        const snap = await organizationRef(requestedOrgId).get();
        if (!snap.exists) {
          return res.status(404).json({ error: "Organization not found" });
        }
        return res.json({ organization: snap.data() });
      }

      if (!userEmail) {
        return res.status(404).json({ error: "Organization not found" });
      }

      const membership = await resolveActiveOrganizationMembership(req.user || {});
      if (!membership) return res.status(404).json({ error: 'Organization not found' });
      const orgSnap = await organizationRef(membership.orgId).get();
      return res.json({ organization: orgSnap.data() });
    } catch (error: any) {
      console.error("Active organization lookup failed:", error);
      return res.status(500).json({
        error: "ORG_LOOKUP_FAILED",
        message: error?.message || "Unable to load organization.",
      });
    }
  }

  /**
   * 3. GET /api/org/:orgId/members
   * Returns members belonging to the organization
   */
  app.get(
    "/api/org/:orgId/members",
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        if (
          !(await canOperateInOrganization(req.params.orgId, req, [
            "organization_admin",
            "organization_creator",
          ]))
        ) {
          return res.status(403).json({
            error: "FORBIDDEN",
            message:
              "Only organization administrators and editors can view this roster.",
          });
        }
        const members = await membersRef(req.params.orgId).get();
        const actorIsOrganizationAdmin = await canManageOrganization(
          req.params.orgId,
          req,
        );
        const list = members.docs
          .map((doc) => doc.data() as OrgMember)
          .filter(
            (member) =>
              actorIsOrganizationAdmin ||
              member.invitedByUid === req.user?.uid ||
              member.email.toLowerCase() ===
                String(req.user?.email || "").toLowerCase(),
          );
        return res.json({ total: list.length, members: list });
      } catch (error: any) {
        console.error("Organization members lookup failed:", error);
        return res.status(500).json({
          error: "ORG_MEMBERS_LOOKUP_FAILED",
          message: error?.message || "Unable to load organization members.",
        });
      }
    },
  );

  /**
   * 4. POST /api/org/:orgId/invite
   * Bulk or single invite for faculty, tutors, or students
   */
  // Authorization is resolved against active organization membership below.
  // Do not rely on a potentially stale Firebase custom-role claim here: newly
  // onboarded administrators may still have a token issued before promotion.
  app.post(
    "/api/org/:orgId/invite",
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const orgId = req.params.orgId;
        if (
          !(await canOperateInOrganization(orgId, req, [
            "organization_admin",
            "organization_creator",
          ]))
        ) {
          return res.status(403).json({
            error: "FORBIDDEN",
            message:
              "Only organization administrators and editors can invite learners.",
          });
        }
        const { email, name, role, department } = req.body;
        const normalizedEmail = String(email || "")
          .trim()
          .toLowerCase();

        if (!normalizedEmail || !normalizedEmail.includes("@")) {
          return res
            .status(400)
            .json({ error: "Email is required for invitation" });
        }
        if (hasPlatformAccess(normalizedEmail)) {
          return res.status(400).json({
            error: "PLATFORM_ADMIN_CANNOT_BE_ORG_MEMBER",
            message:
              "Platform administrator accounts cannot be invited into an organization role.",
          });
        }

        const memberRole = safeRole(role);
        const actorIsOrganizationAdmin = await canManageOrganization(
          orgId,
          req,
        );
        if (
          !actorIsOrganizationAdmin &&
          !req.user.isPlatformAdmin &&
          !hasPlatformAccess(req.user.email) &&
          memberRole !== "organization_learner"
        ) {
          return res.status(403).json({
            error: "ROLE_NOT_ALLOWED",
            message: "Organization creators can invite learners only.",
          });
        }
        if (memberRole === "organization_learner") {
          const existingUsers = await adminFirestore
            .collection(USERS_COLLECTION)
            .where("email", "==", normalizedEmail)
            .limit(1)
            .get();
          const existingUser = existingUsers.docs[0]?.data();
          const provisionedForThisInvitation = existingUser?.pendingMembership?.orgId === orgId && !existingUser?.onboardingCompleted;
          if (existingUser && existingUser.accountScope !== "organization" && !provisionedForThisInvitation) {
            return res.status(409).json({
              error: "PERSONAL_ACCOUNT_EMAIL_CONFLICT",
              message:
                "This email already has a personal account and cannot be added as an organization learner.",
            });
          }
        }
        const memberInvite = createOrganizationInviteToken();
        let newMember: OrgMember = {
          id: `mem-${createHash("sha256").update(normalizedEmail).digest("hex")}`,
          orgId,
          email: normalizedEmail,
          name: name || normalizedEmail.split("@")[0],
          role: memberRole,
          status: "invited",
          department: department || "General",
          joinedAt: Date.now(),
          invitedByUid: req.user?.uid,
          invitedByEmail: req.user?.email || "",
          invitationTokenHash: memberInvite.hash,
          invitationExpiresAt: memberInvite.expiresAt,
          invitationDeliveryStatus: "pending",
          invitationDeliveryAttempts: 0,
        };

        const orgRef = organizationRef(orgId);
        let memberRef = membersRef(orgId).doc(newMember.id);
        let organizationName = "your organization";

        await adminFirestore.runTransaction(async (transaction) => {
          const [orgSnap, membersSnapshot, controlSnapshot] = await Promise.all(
            [
              transaction.get(orgRef),
              transaction.get(membersRef(orgId)),
              transaction.get(
                adminFirestore
                  .collection(TENANT_CONTROLS_COLLECTION)
                  .doc(orgId),
              ),
            ],
          );
          if (!orgSnap.exists || orgSnap.data()?.archivedAt) {
            throw new Error("ORG_NOT_FOUND");
          }
          const now = Date.now();
          const matching = membersSnapshot.docs.filter(document => String(document.data()?.email || "").trim().toLowerCase() === normalizedEmail);
          // Check the entire roster inside the transaction: legacy duplicates and
          // concurrent requests must not hide an active/pending membership.
          const blocking = matching.find(document => {
            const member = document.data();
            return member.status === "active" || member.status === "suspended" ||
              (member.status === "invited" && Number(member.invitationExpiresAt || 0) > now);
          });
          if (blocking) throw new Error(blocking.data()?.status === "suspended" ? "MEMBER_SUSPENDED" : "DUPLICATE_ORGANIZATION_INVITATION");
          const reusable = matching.filter(document => ["expired", "revoked", "invited"].includes(String(document.data()?.status)))
            .sort((left, right) => left.id.localeCompare(right.id));
          const existing = reusable.find(document => document.id === newMember.id) || reusable[0];
          if (matching.length && !existing) throw new Error("MEMBER_NOT_REINVITABLE");
          if (existing) {
            memberRef = existing.ref;
            newMember = { ...newMember, id: existing.id,
              ...(typeof existing.data()?.creditAllocation === "number" ? { creditAllocation: existing.data()!.creditAllocation } : {}),
              ...(typeof existing.data()?.creditUsed === "number" ? { creditUsed: existing.data()!.creditUsed } : {}) };
          }
          const seatLimit = controlSnapshot.exists
            ? controlSnapshot.data()?.seatLimit
            : null;
          const occupiedSeats = membersSnapshot.docs.filter((document) =>
            document.id !== newMember.id && ["active", "invited"].includes(String(document.data()?.status)),
          ).length;
          if (typeof seatLimit === "number" && occupiedSeats >= seatLimit)
            throw new Error("SEAT_LIMIT_REACHED");
          const org = orgSnap.data() as ServerOrganization;
          organizationName = org.name;
          const occupiedMembers = membersSnapshot.docs.filter(document => document.id !== newMember.id && ["active", "invited"].includes(String(document.data()?.status))).map(document => document.data());
          occupiedMembers.push(newMember);
          const stats = { ...(org.stats || defaultStats()),
            activeInstructors: occupiedMembers.filter(member => member.role === "organization_creator").length,
            activeStudents: occupiedMembers.filter(member => member.role === "organization_learner").length };
          // Replace obsolete token/acceptance/revocation fields with the fresh invitation.

          transaction.set(memberRef, newMember);
          transaction.update(orgRef, { stats, updatedAt: Date.now() });
        });
        let emailSent = true;
        let emailError: string | undefined;
        try {
          await sendOrganizationInviteEmail({
            orgId,
            email: normalizedEmail,
            name: newMember.name,
            organizationName,
            role: memberRole,
            signInUrl: invitationUrl(req, memberInvite.token),
          });
          await memberRef.update({
            invitationDeliveryStatus: "sent",
            invitationDeliveryAttempts: 1,
            invitationLastSentAt: Date.now(),
          });
        } catch (error) {
          emailSent = false;
          emailError =
            error instanceof Error ? error.message : "Email delivery failed.";
          console.error("Organization invitation email failed:", error);
          await memberRef.update({
            invitationDeliveryStatus: "failed",
            invitationDeliveryAttempts: 1,
            invitationLastSentAt: Date.now(),
          });
        }

        return res.json({
          success: true,
          message: emailSent
            ? `Invitation email sent to ${normalizedEmail}`
            : `Invitation created, but the email could not be delivered to ${normalizedEmail}.`,
          member: newMember,
          emailSent,
          ...(emailError ? { emailError } : {}),
        });
      } catch (error: any) {
        if (["DUPLICATE_ORGANIZATION_INVITATION", "MEMBER_SUSPENDED", "MEMBER_NOT_REINVITABLE"].includes(error?.message))
          return res.status(409).json({ error: error.message, message: error.message === "MEMBER_SUSPENDED"
            ? "This member is suspended. Restore their access before inviting them."
            : "This email already has organization membership or a pending invitation." });
        if (error?.message === "ORG_NOT_FOUND") {
          return res.status(404).json({ error: "Organization not found" });
        }
        if (error?.message === "SEAT_LIMIT_REACHED") {
          return res
            .status(409)
            .json({
              error: "SEAT_LIMIT_REACHED",
              message:
                "All organization seats are currently assigned or reserved by pending invitations.",
            });
        }
        console.error("Organization invite failed:", error);
        return res.status(500).json({
          error: "ORG_INVITE_FAILED",
          message: error?.message || "Unable to invite organization member.",
        });
      }
    },
  );

  app.get(
    "/api/org/:orgId/seat-availability",
    async (req: AuthenticatedRequest, res: Response) => {
      const orgId = String(req.params.orgId || "");
      if (
        !(await canOperateInOrganization(orgId, req, [
          "organization_admin",
          "organization_creator",
        ]))
      )
        return res.status(403).json({ error: "FORBIDDEN" });
      const [organization, members, control] = await Promise.all([
        organizationRef(orgId).get(),
        membersRef(orgId).get(),
        adminFirestore.collection(TENANT_CONTROLS_COLLECTION).doc(orgId).get(),
      ]);
      if (!organization.exists || organization.data()?.archivedAt)
        return res.status(404).json({ error: "ORG_NOT_FOUND" });
      const used = members.docs.filter((document) =>
        ["active", "invited"].includes(String(document.data()?.status)),
      ).length;
      const seatLimit =
        typeof control.data()?.seatLimit === "number"
          ? control.data()!.seatLimit
          : null;
      return res.json({
        seatLimit,
        used,
        available: seatLimit === null ? null : Math.max(0, seatLimit - used),
      });
    },
  );

  app.post(
    "/api/org/:orgId/members/:memberId/invitation/resend",
    async (req: AuthenticatedRequest, res: Response) => {
      const orgId = String(req.params.orgId || "");
      if (!(await canManageOrganization(orgId, req)))
        return res
          .status(403)
          .json({
            error: "FORBIDDEN",
            message: "Only organization administrators can resend invitations.",
          });
      const memberRef = membersRef(orgId).doc(
        String(req.params.memberId || ""),
      );
      const newInvite = createOrganizationInviteToken();
      let member: OrgMember | null = null;
      let organizationName = "your organization";
      try {
        await adminFirestore.runTransaction(async (transaction) => {
          const [organization, snapshot] = await Promise.all([
            transaction.get(organizationRef(orgId)),
            transaction.get(memberRef),
          ]);
          if (!organization.exists || organization.data()?.archivedAt)
            throw new Error("ORG_NOT_FOUND");
          if (!snapshot.exists) throw new Error("MEMBER_NOT_FOUND");
          member = snapshot.data() as OrgMember;
          if (member!.status !== "invited" && member!.status !== "expired")
            throw new Error("INVITATION_NOT_PENDING");
          organizationName = String(
            organization.data()?.name || organizationName,
          );
          transaction.update(memberRef, {
            status: "invited",
            invitationTokenHash: newInvite.hash,
            invitationExpiresAt: newInvite.expiresAt,
            invitationDeliveryStatus: "pending",
            invitationDeliveryAttempts:
              Number(member!.invitationDeliveryAttempts || 0) + 1,
            invitationLastSentAt: Date.now(),
            invitationRevokedAt: null,
          });
        });
      } catch (error: any) {
        const status =
          error?.message === "ORG_NOT_FOUND" ||
          error?.message === "MEMBER_NOT_FOUND"
            ? 404
            : 409;
        return res
          .status(status)
          .json({
            error: error?.message || "INVITATION_RESEND_FAILED",
            message: "This invitation cannot be resent.",
          });
      }
      try {
        await sendOrganizationInviteEmail({
          orgId,
          email: member!.email,
          name: member!.name,
          organizationName,
          role: member!.role,
          signInUrl: invitationUrl(req, newInvite.token),
        });
        await memberRef.update({ invitationDeliveryStatus: "sent" });
        return res.json({
          success: true,
          member: {
            ...member!,
            status: "invited",
            invitationDeliveryStatus: "sent",
            invitationExpiresAt: newInvite.expiresAt,
          },
        });
      } catch (error) {
        await memberRef.update({ invitationDeliveryStatus: "failed" });
        return res
          .status(502)
          .json({
            error: "INVITATION_DELIVERY_FAILED",
            message:
              "Invitation refreshed, but email delivery failed. You can retry sending it.",
          });
      }
    },
  );

  app.post(
    "/api/org/:orgId/members/:memberId/invitation/revoke",
    async (req: AuthenticatedRequest, res: Response) => {
      const orgId = String(req.params.orgId || "");
      if (!(await canManageOrganization(orgId, req)))
        return res
          .status(403)
          .json({
            error: "FORBIDDEN",
            message: "Only organization administrators can revoke invitations.",
          });
      const memberRef = membersRef(orgId).doc(
        String(req.params.memberId || ""),
      );
      const snapshot = await memberRef.get();
      if (!snapshot.exists)
        return res.status(404).json({ error: "MEMBER_NOT_FOUND" });
      const member = snapshot.data() as OrgMember;
      if (member.status !== "invited" && member.status !== "expired")
        return res
          .status(409)
          .json({
            error: "INVITATION_NOT_PENDING",
            message: "Only pending invitations can be revoked.",
          });
      await memberRef.update({
        status: "revoked",
        invitationTokenHash: "",
        invitationRevokedAt: Date.now(),
        invitationDeliveryStatus: "failed",
      });
      return res.json({ success: true });
    },
  );

  /** Sets a member's lifetime AI-credit spending allowance for this organization. */
  app.patch(
    "/api/org/:orgId/members/:memberId/credit-allocation",
    async (req: AuthenticatedRequest, res: Response) => {
      const orgId = req.params.orgId;
      const allocation = Number(req.body?.creditAllocation);
      if (
        !req.user ||
        !Number.isInteger(allocation) ||
        allocation < 0 ||
        allocation > 10_000_000
      ) {
        return res.status(400).json({
          error: "INVALID_CREDIT_ALLOCATION",
          message:
            "Credit allocation must be a whole number between 0 and 10,000,000.",
        });
      }
      try {
        const org = await organizationRef(orgId).get();
        if (!org.exists)
          return res.status(404).json({
            error: "ORG_NOT_FOUND",
            message: "Organization not found.",
          });
        if (!(await canManageOrganization(orgId, req))) {
          return res.status(403).json({
            error: "FORBIDDEN",
            message: "Only an organization administrator can allocate credits.",
          });
        }
        const memberRef = membersRef(orgId).doc(req.params.memberId);
        let member: OrgMember | null = null;
        await adminFirestore.runTransaction(async (transaction) => {
          const snapshot = await transaction.get(memberRef);
          if (!snapshot.exists) throw new Error("MEMBER_NOT_FOUND");
          member = snapshot.data() as OrgMember;
          if (allocation < Number(member.creditUsed || 0))
            throw new Error("ALLOCATION_BELOW_USED_CREDITS");
          transaction.update(memberRef, {
            creditAllocation: allocation,
            creditUsed: Number(member.creditUsed || 0),
          });
        });
        return res.json({
          success: true,
          member: { ...member!, creditAllocation: allocation },
        });
      } catch (error: any) {
        const status =
          error?.message === "MEMBER_NOT_FOUND"
            ? 404
            : error?.message === "ALLOCATION_BELOW_USED_CREDITS"
              ? 400
              : 500;
        const message =
          error?.message === "ALLOCATION_BELOW_USED_CREDITS"
            ? "Allowance cannot be lower than credits this member has already used."
            : "Unable to update member credit allocation.";
        return res.status(status).json({
          error: error?.message || "CREDIT_ALLOCATION_FAILED",
          message,
        });
      }
    },
  );

  /**
   * 5. POST /api/org/verify-domain
   * Verifies if an email belongs to any registered organization
   */
  app.post(
    "/api/org/verify-domain",
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const { email } = req.body;
        if (!email || !String(email).includes("@")) {
          return res.status(400).json({ error: "Valid email is required" });
        }

        const domain = String(email).split("@")[1].toLowerCase().trim();
        const query = await adminFirestore
          .collection(ORGANIZATIONS_COLLECTION)
          .where("allowedDomains", "array-contains", domain)
          .limit(1)
          .get();

        if (query.empty) {
          return res.json({ matched: false });
        }

        const matchedOrg = query.docs[0].data() as ServerOrganization;
        return res.json({
          matched: true,
          orgId: matchedOrg.id,
          orgName: matchedOrg.name,
          orgType: matchedOrg.type,
          autoRole: "individual_learner",
        });
      } catch (error: any) {
        console.error("Organization domain verification failed:", error);
        return res.status(500).json({
          error: "ORG_DOMAIN_VERIFY_FAILED",
          message: error?.message || "Unable to verify organization domain.",
        });
      }
    },
  );
}
