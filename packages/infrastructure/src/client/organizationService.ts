import { collection, doc, getDocs, setDoc } from "firebase/firestore";
import { OrganizationProfile, OrganizationType, ORGANIZATION_PRESETS, OrgMember } from "../../../domain/src/organization/types";
import { SystemAdminService } from "./systemAdminService";
import { auth, db } from "./firebase";
import type { AccountRole } from "../../../domain/src/auth/accountAccess";
import { getOrganizationInvitationToken } from './organizationInvitationToken';

const ORGANIZATIONS_COLLECTION = "organizations";
const MEMBERS_COLLECTION = "members";

/**
 * Service to manage multi-tenant organization profiles, user memberships, role assignments, and LTI integrations.
 */
export class OrganizationService {
  static async getPendingInvitation(invitationToken = getOrganizationInvitationToken()): Promise<{
    memberId: string;
    orgId: string;
    organizationName: string;
    role: string;
    expiresAt?: number;
    status?: 'invited' | 'accepted';
  } | null> {
    const token = await auth.currentUser?.getIdToken();
    if (!token) return null;
    const response = await fetch("/api/org/invitations/pending", {
      headers: { Authorization: `Bearer ${token}`, ...(invitationToken ? { 'X-Organization-Invite-Token': invitationToken } : {}) },
    });
    if (!response.ok) throw new Error('Unable to check your invitation. Please try again.');
    const data = (await response.json()) as {
      invitation?: {
        memberId: string;
        orgId: string;
        organizationName: string;
        role: string;
        expiresAt?: number;
        status?: 'invited' | 'accepted';
      } | null;
    };
    return data.invitation || null;
  }

  static async acceptInvitation(
    orgId: string,
    invitationToken: string,
  ): Promise<{ orgId: string; role: AccountRole; alreadyAccepted: boolean }> {
    const authToken = await auth.currentUser?.getIdToken();
    if (!authToken)
      throw new Error("Please sign in before accepting the invitation.");
    const response = await fetch(
      `/api/org/invitations/${encodeURIComponent(orgId)}/accept`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ token: invitationToken }),
      },
    );
    const data = (await response.json().catch(() => ({}))) as {
      message?: string;
      error?: string;
      orgId?: string;
      role?: AccountRole;
      alreadyAccepted?: boolean;
    };
    if (!response.ok)
      throw new Error(
        data.message || data.error || "Unable to accept invitation.",
      );
    if (!data.orgId || !data.role) throw new Error('Invitation acceptance is still synchronizing. Please retry.');
    return { orgId: data.orgId, role: data.role, alreadyAccepted: Boolean(data.alreadyAccepted) };
  }
  static async getCurrentOrganization(): Promise<OrganizationProfile | null> {
    const token = await auth.currentUser?.getIdToken();
    if (!token) return null;

    const response = await fetch("/api/org/active", {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (response.status === 404) return null;
    const data = (await response.json().catch(() => ({}))) as {
      organization?: OrganizationProfile;
      error?: string;
      message?: string;
    };
    if (!response.ok)
      throw new Error(
        data.message || data.error || "Unable to load organization.",
      );
    return data.organization || null;
  }
  static async getOrganization(
    orgId: string,
  ): Promise<OrganizationProfile | null> {
    const token = await auth.currentUser?.getIdToken();
    if (!token) return null;
    const response = await fetch(`/api/org/${encodeURIComponent(orgId)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (response.status === 404) return null;
    const data = await response.json();
    if (!response.ok)
      throw new Error(
        data.message || data.error || "Unable to load organization.",
      );
    return data.organization || null;
  }

  static async hydrateOrganizationsFromDatabase(): Promise<
    OrganizationProfile[]
  > {
    const snapshot = await getDocs(collection(db, ORGANIZATIONS_COLLECTION));
    return snapshot.docs.map((item) => item.data() as OrganizationProfile);
  }

  /**
   * Retrieves all organizations in the platform registry.
   */
  static getAllOrganizations(): OrganizationProfile[] {
    return [];
  }

  /**
   * Saves or updates an organization in the platform registry.
   */
  static saveActiveOrganization(
    profile: OrganizationProfile,
  ): OrganizationProfile {
    const updated = { ...profile, updatedAt: Date.now() };
    void setDoc(doc(db, ORGANIZATIONS_COLLECTION, updated.id), updated, {
      merge: true,
    }).catch((error) => {
      console.warn("Failed to save organization profile to database", error);
    });
    return updated;
  }

  /**
   * Finds the organization corresponding to a user by email, membership, ownership, or active impersonation.
   * Returns NULL if the user does NOT belong to any organization.
   */
  static getUserOrganization(
    userEmail?: string | null,
  ): OrganizationProfile | null {
    if (!userEmail) return null;
    const normalizedEmail = userEmail.toLowerCase().trim();

    // 1. Check if super admin is currently impersonating a tenant
    const impersonated = SystemAdminService.getImpersonatedTenant();
    if (impersonated) {
      return impersonated as OrganizationProfile;
    }

    // Browser storage is deliberately not used for organization resolution.
    return null;
  }

  /**
   * Sets the active organization for a specific user.
   */
  static setUserActiveOrganization(userEmail: string, orgId: string): void {
    void userEmail;
    void orgId;
  }

  /**
   * Returns active organization for current user or null if none.
   */
  static getActiveOrganization(
    userEmail?: string | null,
  ): OrganizationProfile | null {
    return this.getUserOrganization(userEmail);
  }

  /**
   * Returns the user's canonical role in the organization.
   */
  static getUserRole(
    orgId: string,
    userEmail?: string | null,
  ): AccountRole | null {
    if (!userEmail) return null;
    const normalizedEmail = userEmail.toLowerCase().trim();

    if (SystemAdminService.isSuperAdmin(normalizedEmail)) {
      return "platform_admin";
    }

    const org = this.getAllOrganizations().find((t) => t.id === orgId);
    if (
      org &&
      org.adminEmail &&
      org.adminEmail.toLowerCase().trim() === normalizedEmail
    ) {
      return "organization_admin";
    }

    const members = this.getOrgMembersSync(orgId);
    const member = members.find(
      (m) => m.email.toLowerCase().trim() === normalizedEmail,
    );
    if (member) {
      return member.role;
    }

    return null;
  }

  /**
   * Checks if user has admin privileges for the specified organization.
   */
  static isUserOrgAdmin(orgId: string, userEmail?: string | null): boolean {
    const role = this.getUserRole(orgId, userEmail);
    return role === "organization_admin";
  }

  /**
   * Synchronous helper to fetch members from local storage.
   */
  private static getOrgMembersSync(orgId: string): OrgMember[] {
    void orgId;
    return [];
  }

  /**
   * Save members list for an organization.
   */
  private static saveOrgMembersSync(orgId: string, members: OrgMember[]): void {
    void orgId;
    void members;
  }

  /**
   * Fetches member roster for an organization.
   */
  static async fetchMembers(orgId: string): Promise<OrgMember[]> {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error("Please sign in to view organization members.");
    const response = await fetch(
      `/api/org/${encodeURIComponent(orgId)}/members`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    const data = (await response.json().catch(() => ({}))) as {
      members?: OrgMember[];
      error?: string;
      message?: string;
    };
    if (!response.ok)
      throw new Error(
        data.message || data.error || "Unable to load organization members.",
      );
    return data.members || [];
  }

  static async getSeatAvailability(
    orgId: string,
  ): Promise<{
    seatLimit: number | null;
    used: number;
    available: number | null;
  }> {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error("Please sign in to view seat availability.");
    const response = await fetch(
      `/api/org/${encodeURIComponent(orgId)}/seat-availability`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    const data = (await response.json().catch(() => ({}))) as {
      seatLimit?: number | null;
      used?: number;
      available?: number | null;
      message?: string;
      error?: string;
    };
    if (!response.ok)
      throw new Error(
        data.message || data.error || "Unable to load seat availability.",
      );
    return {
      seatLimit: typeof data.seatLimit === "number" ? data.seatLimit : null,
      used: Number(data.used) || 0,
      available: typeof data.available === "number" ? data.available : null,
    };
  }

  static async resendMemberInvitation(
    orgId: string,
    memberId: string,
  ): Promise<{ success: boolean; member?: OrgMember; error?: string }> {
    const token = await auth.currentUser?.getIdToken();
    if (!token)
      return {
        success: false,
        error: "Please sign in before resending an invitation.",
      };
    const response = await fetch(
      `/api/org/${encodeURIComponent(orgId)}/members/${encodeURIComponent(memberId)}/invitation/resend`,
      { method: "POST", headers: { Authorization: `Bearer ${token}` } },
    );
    const data = (await response.json().catch(() => ({}))) as {
      success?: boolean;
      member?: OrgMember;
      message?: string;
      error?: string;
    };
    return response.ok && data.success
      ? { success: true, member: data.member }
      : {
          success: false,
          error: data.message || data.error || "Unable to resend invitation.",
        };
  }

  static async revokeMemberInvitation(
    orgId: string,
    memberId: string,
  ): Promise<{ success: boolean; error?: string }> {
    const token = await auth.currentUser?.getIdToken();
    if (!token)
      return {
        success: false,
        error: "Please sign in before revoking an invitation.",
      };
    const response = await fetch(
      `/api/org/${encodeURIComponent(orgId)}/members/${encodeURIComponent(memberId)}/invitation/revoke`,
      { method: "POST", headers: { Authorization: `Bearer ${token}` } },
    );
    const data = (await response.json().catch(() => ({}))) as {
      success?: boolean;
      message?: string;
      error?: string;
    };
    return response.ok && data.success
      ? { success: true }
      : {
          success: false,
          error: data.message || data.error || "Unable to revoke invitation.",
        };
  }

  /**
   * Invites or adds a member to an organization with a specific role.
   */
  static async inviteMember(
    orgId: string,
    memberData: {
      email: string;
      name?: string;
      role:
        | "organization_admin"
        | "organization_creator"
        | "organization_support"
        | "organization_learner";
      department?: string;
    },
  ): Promise<{
    success: boolean;
    member?: OrgMember;
    error?: string;
    emailSent?: boolean;
  }> {
    const normalizedEmail = memberData.email.toLowerCase().trim();
    if (!normalizedEmail || !normalizedEmail.includes("@")) {
      return { success: false, error: "Invalid email address" };
    }

    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        return {
          success: false,
          error:
            "Please sign in with your workspace account before inviting team members.",
        };
      }

      const response = await fetch(
        `/api/org/${encodeURIComponent(orgId)}/invite`,
        {
          method: "POST",
          signal: AbortSignal.timeout(30_000),
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ ...memberData, email: normalizedEmail }),
        },
      );
      const data = (await response.json().catch(() => ({}))) as {
        success?: boolean;
        member?: OrgMember;
        error?: string;
        message?: string;
        emailSent?: boolean;
      };
      if (!response.ok || !data.success || !data.member) {
        return {
          success: false,
          error:
            data.message ||
            data.error ||
            `Unable to invite team member (${response.status}).`,
        };
      }

      return { success: true, member: data.member, emailSent: data.emailSent };
    } catch (error) {
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : "Unable to invite team member.",
      };
    }
  }

  static async getLtiConfiguration(orgId: string): Promise<{ configured: boolean; loginUrl?: string; launchUrl?: string; jwksUrl?: string; registrations: Array<{ issuer: string; clientId: string; deploymentId: string; gradeSyncEnabled: boolean }> }> {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error("Sign in to view LMS configuration.");
    const response = await fetch(`/api/lti/configuration/${encodeURIComponent(orgId)}`, { headers: { Authorization: `Bearer ${token}` } });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Unable to load LMS configuration.");
    return data;
  }

  static async updateLmsMetadata(orgId: string, metadata: Pick<OrganizationProfile['ltiConfig'], 'clientId' | 'deploymentId' | 'issuerUrl' | 'keysetUrl'>): Promise<OrganizationProfile> {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error("Please sign in to update LMS settings.");
    const response = await fetch(`/api/org/${encodeURIComponent(orgId)}/lms-metadata`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(metadata),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Unable to save LMS settings.");
    return data.organization;
  }

  static async updateMemberCreditAllocation(
    orgId: string,
    memberId: string,
    creditAllocation: number,
  ): Promise<{ success: boolean; member?: OrgMember; error?: string }> {
    const token = await auth.currentUser?.getIdToken();
    if (!token)
      return {
        success: false,
        error: "Please sign in before allocating credits.",
      };
    const response = await fetch(
      `/api/org/${encodeURIComponent(orgId)}/members/${encodeURIComponent(memberId)}/credit-allocation`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ creditAllocation }),
      },
    );
    const data = (await response.json().catch(() => ({}))) as {
      success?: boolean;
      member?: OrgMember;
      error?: string;
      message?: string;
    };
    return response.ok && data.success
      ? { success: true, member: data.member }
      : {
          success: false,
          error:
            data.message || data.error || "Unable to update credit allocation.",
        };
  }
  static async updateOrganizationEntitlements(
    orgId: string,
    seatLimit: number,
    creditAdjustment: number,
  ) {
    const token = await auth.currentUser?.getIdToken();
    if (!token)
      return {
        success: false,
        error: "Please sign in before updating organization entitlements.",
      };
    const response = await fetch(
      `/api/org/${encodeURIComponent(orgId)}/entitlements`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ seatLimit, creditAdjustment }),
      },
    );
    const data = (await response.json().catch(() => ({}))) as {
      success?: boolean;
      seatLimit?: number;
      creditBalance?: number;
      message?: string;
      error?: string;
    };
    return response.ok && data.success
      ? {
          success: true,
          seatLimit: data.seatLimit,
          creditBalance: data.creditBalance,
        }
      : {
          success: false,
          error:
            data.message ||
            data.error ||
            "Unable to update organization entitlements.",
        };
  }

  static async archiveOrganization(
    orgId: string,
    confirmName: string,
  ): Promise<{ success: boolean; error?: string }> {
    const token = await auth.currentUser?.getIdToken();
    if (!token)
      return {
        success: false,
        error: "Please sign in before archiving an organization.",
      };
    const response = await fetch(`/api/org/${encodeURIComponent(orgId)}`, {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ confirmName }),
    });
    const data = (await response.json().catch(() => ({}))) as {
      success?: boolean;
      error?: string;
      message?: string;
    };
    return response.ok && data.success
      ? { success: true }
      : {
          success: false,
          error:
            data.message || data.error || "Unable to archive organization.",
        };
  }

  /**
   * Assigns a user to an organization directly (used by Super Admin or Tenant Admin).
   */
  static assignUserToOrg(
    orgId: string,
    email: string,
    role:
      | "organization_admin"
      | "organization_creator"
      | "organization_support"
      | "organization_learner",
    name?: string,
    department?: string,
  ): OrgMember {
    const normalizedEmail = email.toLowerCase().trim();
    const members = this.getOrgMembersSync(orgId);
    const existingIndex = members.findIndex(
      (m) => m.email.toLowerCase().trim() === normalizedEmail,
    );

    const member: OrgMember = {
      id:
        existingIndex >= 0
          ? members[existingIndex].id
          : `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      orgId,
      email: normalizedEmail,
      name: name || normalizedEmail.split("@")[0],
      role,
      status: "active",
      department: department || "General",
      joinedAt:
        existingIndex >= 0 ? members[existingIndex].joinedAt : Date.now(),
    };

    if (existingIndex >= 0) {
      members[existingIndex] = member;
    } else {
      members.unshift(member);
    }

    this.saveOrgMembersSync(orgId, members);
    this.setUserActiveOrganization(normalizedEmail, orgId);
    return member;
  }

  /**
   * Creates/onboards a new organization on behalf of the creator/admin user.
   */
  static finishOnboardingAttempt(): void {
    if (auth.currentUser) sessionStorage.removeItem(`vlearn.workspaceCreation.${auth.currentUser.uid}`);
  }

  static async onboardOrganization(
    payload: Partial<OrganizationProfile> & { creatorEmail?: string },
  ): Promise<{
    success: boolean;
    organization?: OrganizationProfile;
    error?: string;
  }> {
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        return {
          success: false,
          error:
            "Please sign in with a verified workspace account before creating an organization.",
        };
      }

      const storageKey = `vlearn.workspaceCreation.${auth.currentUser!.uid}`;
      const serialized = JSON.stringify(payload);
      let attempt: { key: string; payload: string } | null = null;
      try { attempt = JSON.parse(sessionStorage.getItem(storageKey) || "null"); } catch { /* Replace invalid stored attempts. */ }
      if (!attempt || attempt.payload !== serialized) {
        attempt = { key: crypto.randomUUID(), payload: serialized };
        sessionStorage.setItem(storageKey, JSON.stringify(attempt));
      }
      const response = await fetch("/api/org/onboard", {
        method: "POST",
        signal: AbortSignal.timeout(30_000),
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": attempt.key,
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = (await response.json().catch(() => ({}))) as {
        success?: boolean;
        platformAdmin?: boolean;
        organization?: OrganizationProfile;
        error?: string;
        message?: string;
      };
      if (!response.ok || !data.success || !data.organization) {
        return {
          success: false,
          error:
            data.message ||
            data.error ||
            `Unable to create organization (${response.status}).`,
        };
      }

      return { success: true, organization: data.organization };
    } catch (error) {
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : "Unable to create organization.",
      };
    }
  }

  /**
   * Applies a preset template to an existing organization profile.
   */
  static applyPresetType(
    current: OrganizationProfile,
    type: OrganizationType,
  ): OrganizationProfile {
    const preset = ORGANIZATION_PRESETS[type];

    const updated: OrganizationProfile = {
      ...current,
      type,
      creatorTitle: preset?.creatorTitle || current.creatorTitle,
      learnerTitle: preset?.learnerTitle || current.learnerTitle,
      branding: {
        ...current.branding,
        ...(preset?.branding || {}),
      },
      ltiConfig: preset?.ltiConfig
        ? { ...preset.ltiConfig }
        : current.ltiConfig,
      webhookConfig: preset?.webhookConfig
        ? { ...preset.webhookConfig }
        : current.webhookConfig,
    };

    return this.saveActiveOrganization(updated);
  }

  static async testLmsGradeSync(payload: { projectId: string; score: number }) {
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch("/api/lms/lti-passback", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          lisResultSourcedId: `result-${Date.now()}`,
          score: payload.score,
          lisOutcomeServiceUrl:
            "https://canvas.university.edu/api/lti/v1/tools/outcome",
          projectId: payload.projectId,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      return {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : "Grade passback simulator unavailable.",
      };
    }
  }
}
