import { getAccountWorkspaceRoutes } from '../../../../../packages/domain/src/auth/accountAccess';
import { useEffect, useMemo, useState } from "react";
import { Activity, Building2, CheckCircle2, GraduationCap, HelpCircle, Info, KeyRound, Layers, Mail, Plus, Search, ShieldAlert, ShieldCheck, Sparkles, UserCheck, UserPlus, Users, CreditCard, Ban, RotateCcw, X } from "lucide-react";
import { useRouter } from "../../../../../packages/legacy-shared/src/app/providers/RouterProvider";
import { useAuth } from "../../../../../packages/legacy-shared/src/app/providers/AuthProvider";
import { LmsIntegrationSettings } from "./components/LmsIntegrationSettings";
import { WorkspaceInvitationRecovery } from "./components/WorkspaceInvitationRecovery";
import { OrganizationService } from "../../../../../packages/infrastructure/src/client/organizationService";
import type { OrganizationProfile, OrgMember } from "../../../../../packages/domain/src/organization/types";

function statValue(value: number | undefined, fallback = 0): number {
  return Number.isFinite(value) ? Number(value) : fallback;
}

function roleLabel(member: OrgMember, org: OrganizationProfile): string {
  if (member.role === "organization_creator") return org.creatorTitle;
  if (member.role === "organization_learner") return org.learnerTitle;
  return "Administrator";
}

function orgIcon(type: OrganizationProfile["type"]) {
  if (type === "higher_ed") return GraduationCap;
  if (type === "tutoring_agency") return Sparkles;
  return Building2;
}

function statusTone(status: OrgMember["status"]): string {
  if (status === "active")
    return "bg-emerald-50 text-emerald-700 ring-emerald-200";
  if (status === "invited") return "bg-amber-50 text-amber-700 ring-amber-200";
  return "bg-rose-50 text-rose-700 ring-rose-200";
}

export function OrgAdminDashboardScreen() {
  const { navigate, route } = useRouter();
  const { email, isSuperAdmin, accountAccess } = useAuth();
  const workspaceRoutes = getAccountWorkspaceRoutes(accountAccess?.role);
  const isUsersPage = route === "/app/org/admin/users";

  const [org, setOrg] = useState<OrganizationProfile | null>(null);
  const [isLoadingOrganization, setIsLoadingOrganization] = useState(true);
  const [members, setMembers] = useState<OrgMember[]>([]);
  const [seatAvailability, setSeatAvailability] = useState<{
    seatLimit: number | null;
    used: number;
    available: number | null;
  } | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [rosterFilter, setRosterFilter] = useState<
    "all" | "active" | "invited" | "creators" | "learners"
  >("all");
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [inviteRole, setInviteRole] = useState<
    "organization_creator" | "organization_admin" | "organization_learner"
  >("organization_learner");
  const [inviteDept, setInviteDept] = useState("");
  const [inviteSuccess, setInviteSuccess] = useState(false);
  const [allocationMember, setAllocationMember] = useState<OrgMember | null>(
    null,
  );
  const [allocationValue, setAllocationValue] = useState("0");
  const [isArchiveOpen, setIsArchiveOpen] = useState(false);
  const [archiveConfirmation, setArchiveConfirmation] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadOrganization() {
      setIsLoadingOrganization(true);
      try {
        const requestedOrgId = new URLSearchParams(window.location.search).get(
          "orgId",
        );
        // Organization admins already have an authorized workspace in their
        // account access. Use it when this route is opened without an orgId.
        const activeOrgId = requestedOrgId || accountAccess.orgId;
        const activeOrg = activeOrgId
          ? await OrganizationService.getOrganization(activeOrgId)
          : await OrganizationService.getCurrentOrganization();
        if (cancelled) return;
        setOrg(activeOrg);
        if (!activeOrg) {
          setMembers([]);
          return;
        }
        const [nextMembers, nextSeats] = await Promise.all([
          OrganizationService.fetchMembers(activeOrg.id),
          OrganizationService.getSeatAvailability(activeOrg.id),
        ]);
        if (!cancelled) {
          setMembers(nextMembers);
          setSeatAvailability(nextSeats);
        }
      } catch {
        if (cancelled) return;
        setOrg(null);
        setMembers([]);
      } finally {
        if (!cancelled) setIsLoadingOrganization(false);
      }
    }

    void loadOrganization();
    return () => {
      cancelled = true;
    };
  }, [accountAccess.orgId, email]);

  const showToast = (message: string) => {
    setToastMessage(message);
    window.setTimeout(() => setToastMessage(null), 2600);
  };

  const handleSendInvite = async () => {
    if (!org || !inviteEmail || !inviteEmail.includes("@")) {
      showToast("Enter a valid email address.");
      return;
    }

    const result = await OrganizationService.inviteMember(org.id, {
      email: inviteEmail,
      name: inviteName,
      role: inviteRole,
      department: inviteDept,
    });

    if (!result.member) {
      showToast(result.error || "Unable to invite member.");
      return;
    }

    setMembers([
      result.member,
      ...members.filter((member) => member.email !== result.member?.email),
    ]);
    setSeatAvailability((current) =>
      current?.available === null
        ? current
        : current
          ? {
              ...current,
              used: current.used + 1,
              available: Math.max(0, current.available - 1),
            }
          : current,
    );
    setInviteSuccess(true);
    showToast(
      result.emailSent === false
        ? `${result.member.name} added, but the invitation email could not be delivered.`
        : `Invitation email sent to ${result.member.email}.`,
    );

    window.setTimeout(() => {
      setInviteSuccess(false);
      setIsInviteModalOpen(false);
      setInviteEmail("");
      setInviteName("");
      setInviteDept("");
      setInviteRole("organization_creator");
    }, 1100);
  };

  const saveAllocation = async () => {
    if (!org || !allocationMember || !/^\d+$/.test(allocationValue)) return;
    const result = await OrganizationService.updateMemberCreditAllocation(
      org.id,
      allocationMember.id,
      Number(allocationValue),
    );
    if (!result.success || !result.member)
      return showToast(result.error || "Unable to update allocation.");
    setMembers((current) =>
      current.map((member) =>
        member.id === result.member!.id ? result.member! : member,
      ),
    );
    setAllocationMember(null);
    showToast(`AI-credit allowance updated for ${result.member.name}.`);
  };

  const archiveWorkspace = async () => {
    if (!org) return;
    const result = await OrganizationService.archiveOrganization(
      org.id,
      archiveConfirmation,
    );
    if (!result.success)
      return showToast(result.error || "Unable to archive workspace.");
    setIsArchiveOpen(false);
    setOrg(null);
    setMembers([]);
  };

  const resendInvitation = async (member: OrgMember) => {
    if (!org) return;
    const result = await OrganizationService.resendMemberInvitation(
      org.id,
      member.id,
    );
    if (!result.success || !result.member)
      return showToast(result.error || "Unable to resend invitation.");
    setMembers((current) =>
      current.map((item) =>
        item.id === member.id ? { ...item, ...result.member } : item,
      ),
    );
    showToast(`Invitation resent to ${member.email}.`);
  };

  const revokeInvitation = async (member: OrgMember) => {
    if (!org) return;
    const result = await OrganizationService.revokeMemberInvitation(
      org.id,
      member.id,
    );
    if (!result.success)
      return showToast(result.error || "Unable to revoke invitation.");
    setMembers((current) =>
      current.map((item) =>
        item.id === member.id ? { ...item, status: "revoked" } : item,
      ),
    );
    setSeatAvailability((current) =>
      current?.available === null
        ? current
        : current
          ? {
              ...current,
              used: Math.max(0, current.used - 1),
              available: current.available + 1,
            }
          : current,
    );
    showToast(`Invitation for ${member.email} revoked.`);
  };

  const userRole =
    org?.adminEmail?.trim().toLowerCase() === email.trim().toLowerCase()
      ? "organization_admin"
      : members.find(
          (member) =>
            member.email.trim().toLowerCase() === email.trim().toLowerCase() &&
            member.status === "active",
        )?.role || null;
  const isAdmin = userRole === "organization_admin" || isSuperAdmin;
  const isCreator = userRole === "organization_creator" && !isSuperAdmin;
  const canInviteLearners = isAdmin || isCreator;

  const filteredMembers = useMemo(
    () =>
      members.filter((member) => {
        const query = searchTerm.trim().toLowerCase();
        const matchesFilter =
          rosterFilter === "all" ||
          (rosterFilter === "active" && member.status === "active") ||
          (rosterFilter === "invited" && member.status === "invited") ||
          (rosterFilter === "creators" &&
            (member.role === "organization_creator" ||
              member.role === "organization_admin")) ||
          (rosterFilter === "learners" &&
            member.role === "organization_learner");
        if (!matchesFilter) return false;
        if (!query) return true;

        return (
          member.name.toLowerCase().includes(query) ||
          member.email.toLowerCase().includes(query) ||
          member.department?.toLowerCase().includes(query)
        );
      }),
    [members, rosterFilter, searchTerm],
  );

  if (isLoadingOrganization) {
    return (
      <div
        className="flex min-h-[calc(100vh-7rem)] items-center justify-center bg-[#F6F3EE] px-4 text-sm font-bold text-[#69746e]"
        data-testid="org-loading-screen"
      >
        <div className="flex items-center gap-2">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#fc7303]/25 border-t-[#fc7303]" />
          Loading organization workspace…
        </div>
      </div>
    );
  }

  if (!org) {
    return (
      <div
        className="min-h-[calc(100vh-7rem)] bg-[#F6F3EE] px-4 py-8 text-[#101010]"
        data-testid="org-empty-screen"
      >
        <div className="mx-auto max-w-5xl space-y-7">
          <section className="overflow-hidden rounded-[2rem] border border-black/8 bg-white shadow-sm">
            <div className="grid gap-0 lg:grid-cols-[1.1fr_0.9fr]">
              <div className="p-6 sm:p-8">
                <div className="inline-flex items-center gap-2 rounded-full bg-[#FFF0E5] px-3 py-1 text-[11px] font-black uppercase tracking-[0.14em] text-[#d65e00]">
                  <Building2 size={13} />
                  Individual account
                </div>
                <h1 className="mt-4 text-3xl font-black tracking-tight sm:text-4xl">
                  Create or join an organization workspace.
                </h1>
                <p className="mt-3 max-w-2xl text-sm leading-6 text-[#6F6961]">
                  Organization workspaces unlock team roles, tenant settings,
                  domain access, branded portals, and integration configuration
                  for your learning programs.
                </p>
                <div className="mt-6 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => navigate("/app/org/onboard")}
                    className="inline-flex min-h-11 items-center gap-2 rounded-2xl bg-[#FC7303] px-4 text-xs font-black text-white shadow-md transition hover:bg-[#e36300]"
                  >
                    <Plus size={15} />
                    Create workspace
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      navigate(
                        isSuperAdmin ? "/admin/platform" : workspaceRoutes.support,
                      )
                    }
                    className="inline-flex min-h-11 items-center gap-2 rounded-2xl border border-black/10 bg-[#FAF8F4] px-4 text-xs font-black text-[#625C55] transition hover:bg-[#EFE8DE]"
                  >
                    {isSuperAdmin ? (
                      <ShieldAlert size={15} />
                    ) : (
                      <HelpCircle size={15} />
                    )}
                    {isSuperAdmin ? "View platform tenants" : "Contact support"}
                  </button>
                </div>
              </div>

              <div className="bg-[#101010] p-6 text-white sm:p-8">
                <div className="rounded-[1.5rem] border border-white/10 bg-white/[0.08] p-5">
                  <UserPlus size={26} className="text-[#FC7303]" />
                  <h2 className="mt-4 text-xl font-black">Already invited?</h2>
                  <p className="mt-2 text-sm leading-6 text-white/65">
                    Ask your admin to add this exact account email to their
                    roster. The workspace will appear here automatically.
                  </p>
                  <div className="mt-4 rounded-2xl border border-white/10 bg-black/25 p-3 font-mono text-xs text-[#ffd2ae]">
                    {email || "your-account@email.com"}
                  </div>
                  <div className="mt-4 flex gap-2 rounded-2xl bg-white/[0.07] p-3 text-xs leading-5 text-white/68">
                    <Info size={15} className="mt-0.5 shrink-0 text-sky-300" />
                    Creator/Admin roles can manage projects, members, and tenant
                    configuration. Learner roles see assigned learning content.
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    );
  }

  const OrgIcon = orgIcon(org.type);
  const creatorCount = members.filter(
    (member) =>
      member.role === "organization_creator" ||
      member.role === "organization_admin",
  ).length;
  const learnerCount = members.filter(
    (member) => member.role === "organization_learner",
  ).length;
  const primaryColor = org.branding?.primaryColor || "#FC7303";
  const launchReadiness = [
    { label: "Workspace profile", ready: true },
    {
      label: "Admin roster",
      ready:
        members.some((member) => member.role === "organization_admin") ||
        Boolean(org.adminEmail),
    },
    { label: "Domain rules", ready: org.allowedDomains.length > 0 },
    {
      label: org.webhookConfig?.enabled
        ? "Webhook configured"
        : "LTI metadata configured",
      ready: Boolean(org.ltiConfig?.enabled || org.webhookConfig?.enabled),
    },
  ];

  return (
    <div
      className="min-h-screen bg-[#F6F3EE] px-3 py-4 text-[#101010] sm:px-5 lg:px-8"
      data-testid="org-admin-dashboard"
    >
      {toastMessage && (
        <div className="fixed right-4 top-4 z-[60] flex max-w-sm items-center gap-3 rounded-2xl border border-emerald-200 bg-white px-4 py-3 text-xs font-bold text-emerald-800 shadow-2xl">
          <CheckCircle2 size={17} className="shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      <div className="mx-auto max-w-[1280px] space-y-5">
        <WorkspaceInvitationRecovery key={org.id} orgId={org.id} onRecovered={() => {
          void Promise.all([OrganizationService.fetchMembers(org.id), OrganizationService.getSeatAvailability(org.id)])
            .then(([nextMembers, nextSeats]) => { setMembers(nextMembers); setSeatAvailability(nextSeats); })
            .catch(() => showToast("Invitation sent. Refresh to update the member list."));
        }} />
        {isUsersPage ? (
          <section className="rounded-[2rem] border border-black/8 bg-white p-5 shadow-sm sm:p-7">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[#FC7303]">
                  Organization workspace
                </p>
                <h1 className="mt-1 text-3xl font-black tracking-tight">
                  Users &amp; Invitations
                </h1>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-[#746F68]">
                  Manage access, roles, invitations, and AI-credit allowances for {org.name}.
                </p>
              </div>
              {canInviteLearners && (
                <button
                  type="button"
                  onClick={() => setIsInviteModalOpen(true)}
                  disabled={seatAvailability?.available === 0}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-[#FC7303] px-4 text-xs font-black text-white shadow-lg shadow-[#FC7303]/25 transition hover:bg-[#e36300] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Plus size={15} />
                  Invite member
                </button>
              )}
            </div>
          </section>
        ) : (
        <section className="overflow-hidden rounded-[2rem] border border-black/10 bg-[#101010] text-white shadow-2xl">
          <div className="relative p-5 sm:p-7 lg:p-8">
            <div
              className="absolute -right-24 -top-28 h-72 w-72 rounded-full blur-3xl"
              style={{ backgroundColor: `${primaryColor}55` }}
            />
            <div className="absolute bottom-0 left-28 h-40 w-40 rounded-full bg-emerald-400/15 blur-3xl" />

            <div className="relative grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
              <div className="space-y-5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/10 px-3 py-1 text-[11px] font-black uppercase tracking-[0.14em] text-[#ffd7b5]">
                    <OrgIcon size={13} />
                    {org.type.replace("_", " ")}
                  </span>
                  <span className="rounded-full bg-emerald-400/15 px-3 py-1 text-[11px] font-black uppercase tracking-wide text-emerald-200">
                    Role: {userRole || "Member"}
                  </span>
                </div>

                <div>
                  <h1 className="max-w-4xl text-3xl font-black tracking-tight sm:text-4xl lg:text-5xl">
                    {org.name}
                  </h1>
                  <p className="mt-3 max-w-3xl text-sm leading-6 text-white/68">
                    Manage people, workspace access, domain policy, and
                    LMS/webhook configuration for this tenant.
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {canInviteLearners && (
                    <button
                      type="button"
                      onClick={() => setIsInviteModalOpen(true)}
                      className="inline-flex min-h-11 items-center gap-2 rounded-2xl bg-[#FC7303] px-4 text-xs font-black text-white shadow-lg shadow-[#FC7303]/25 transition hover:bg-[#e36300]"
                    >
                      <Plus size={15} />
                      Invite member
                    </button>
                  )}
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => navigate("/app/org/onboard")}
                      className="inline-flex min-h-11 items-center gap-2 rounded-2xl border border-white/12 bg-white/8 px-4 text-xs font-black text-white transition hover:bg-white/14"
                    >
                      <KeyRound size={15} />
                      Configure workspace
                    </button>
                  )}
                  {isCreator && (
                    <p className="self-center text-xs font-semibold text-white/55">
                      Workspace settings are managed by your administrator.
                    </p>
                  )}
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() =>
                        navigate(
                          `/app/org/admin/billing?orgId=${encodeURIComponent(org.id)}`,
                        )
                      }
                      className="inline-flex min-h-11 items-center gap-2 rounded-2xl border border-white/12 bg-white/8 px-4 text-xs font-black text-white transition hover:bg-white/14"
                    >
                      <CreditCard size={15} /> Workspace billing
                    </button>
                  )}
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setArchiveConfirmation("");
                        setIsArchiveOpen(true);
                      }}
                      className="inline-flex min-h-11 items-center gap-2 rounded-2xl border border-rose-300/40 bg-rose-400/10 px-4 text-xs font-black text-rose-100 transition hover:bg-rose-400/20"
                    >
                      Archive workspace
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => navigate(workspaceRoutes.support)}
                    className="inline-flex min-h-11 items-center gap-2 rounded-2xl border border-white/12 bg-white/8 px-4 text-xs font-black text-white transition hover:bg-white/14"
                  >
                    <HelpCircle size={15} />
                    Support
                  </button>
                </div>
              </div>

              <div className="rounded-[1.6rem] border border-white/10 bg-white/[0.08] p-4 backdrop-blur-md">
                <p className="text-[11px] font-black uppercase tracking-[0.16em] text-white/45">
                  Tenant identity
                </p>
                <div className="mt-3 flex items-center gap-3">
                  <div
                    className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-white shadow-lg"
                    style={{ backgroundColor: primaryColor }}
                  >
                    <OrgIcon size={27} />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-black">
                      {org.branding?.orgName || org.name}
                    </p>
                    <p className="mt-1 truncate font-mono text-[11px] text-white/50">
                      {org.id}
                    </p>
                  </div>
                </div>
                <div className="mt-4 space-y-2">
                  <p className="rounded-2xl bg-white/[0.07] p-3 text-xs text-white/68">
                    Admin:{" "}
                    <span className="font-bold text-white">
                      {org.adminEmail || "Not assigned"}
                    </span>
                  </p>
                  <p className="rounded-2xl bg-white/[0.07] p-3 text-xs text-white/68">
                    Domains:{" "}
                    <span className="font-bold text-white">
                      {org.allowedDomains.join(", ") || "None"}
                    </span>
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
        )}

        {!isUsersPage && (
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            {
              label: org.creatorTitle,
              value: creatorCount || statValue(org.stats?.activeInstructors, 1),
              icon: Users,
              tone: "bg-[#FFF0E5] text-[#d65e00]",
              note: "Admins and creators",
            },
            {
              label: org.learnerTitle,
              value: statValue(org.stats?.activeStudents, learnerCount),
              icon: UserCheck,
              tone: "bg-emerald-50 text-emerald-700",
              note: "Learner seats",
            },
            {
              label: "Lessons",
              value: statValue(org.stats?.totalLessons),
              icon: Layers,
              tone: "bg-sky-50 text-sky-700",
              note: "Published content",
            },
            {
              label: "Responses",
              value: statValue(org.stats?.completedQuizzes),
              icon: Activity,
              tone: "bg-stone-100 text-stone-800",
              note: "Quiz attempts",
            },
          ].map((metric) => {
            const Icon = metric.icon;
            return (
              <div
                key={metric.label}
                className="rounded-3xl border border-black/8 bg-white p-4 shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-black uppercase tracking-wide text-[#7A746B]">
                    {metric.label}
                  </span>
                  <span
                    className={`flex h-9 w-9 items-center justify-center rounded-2xl ${metric.tone}`}
                  >
                    <Icon size={17} />
                  </span>
                </div>
                <p className="mt-3 text-2xl font-black sm:text-3xl">
                  {metric.value.toLocaleString()}
                </p>
                <p className="mt-1 text-[11px] font-semibold text-[#8A837A]">
                  {metric.note}
                </p>
              </div>
            );
          })}
        </section>
        )}

        <section className={isUsersPage ? "" : "grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]"}>
          <div className="rounded-[2rem] border border-black/8 bg-white p-4 shadow-sm sm:p-5">
            <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[#FC7303]">
                  Roster
                </p>
                <h2 className="mt-1 text-2xl font-black tracking-tight">
                  Members and access
                </h2>
                <p className="mt-1 text-sm text-[#746F68]">
                  Invite teammates, confirm roles, and manage each member's
                  AI-credit allowance.
                </p>
                {seatAvailability && (
                  <p className="mt-2 inline-flex rounded-full bg-[#fff4eb] px-2.5 py-1 text-[10px] font-black text-[#c35a23]">
                    {seatAvailability.seatLimit === null
                      ? `${seatAvailability.used} active or reserved seats · Unlimited plan`
                      : `${seatAvailability.available} of ${seatAvailability.seatLimit} seats available`}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="relative">
                  <Search
                    size={15}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8C867E]"
                  />
                  <input
                    value={searchTerm}
                    onChange={(event) => setSearchTerm(event.target.value)}
                    placeholder="Search name, email, department..."
                    className="h-11 w-full rounded-2xl border border-black/10 bg-[#FAF8F4] pl-9 pr-3 text-xs font-semibold outline-none transition focus:border-[#FC7303] sm:w-72"
                  />
                </div>
                {canInviteLearners && (
                  <button
                    type="button"
                    onClick={() => setIsInviteModalOpen(true)}
                    disabled={seatAvailability?.available === 0}
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-2xl bg-[#101010] px-4 text-xs font-black text-white transition hover:bg-[#FC7303] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Plus size={14} />
                    Invite
                  </button>
                )}
              </div>
            </div>

            <div
              className="mb-5 flex flex-wrap gap-2 border-b border-[#eeeae3] pb-4"
              aria-label="Filter workspace members"
            >
              {[
                ["all", `All ${members.length}`],
                [
                  "active",
                  `Active ${members.filter((member) => member.status === "active").length}`,
                ],
                [
                  "invited",
                  `Invited ${members.filter((member) => member.status === "invited").length}`,
                ],
                ["creators", `${org.creatorTitle} ${creatorCount}`],
                ["learners", `${org.learnerTitle} ${learnerCount}`],
              ].map(([filter, label]) => (
                <button
                  key={filter}
                  type="button"
                  onClick={() => setRosterFilter(filter as typeof rosterFilter)}
                  className={`rounded-full px-3 py-1.5 text-[10px] font-black transition ${rosterFilter === filter ? "bg-[#17231f] text-white shadow-sm" : "border border-[#e5e1d9] bg-[#fbfaf7] text-[#68736d] hover:border-[#fc7303]/40 hover:bg-[#fff7f0]"}`}
                >
                  {label}
                </button>
              ))}
              {(searchTerm || rosterFilter !== "all") && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm("");
                    setRosterFilter("all");
                  }}
                  className="px-2 text-[10px] font-black text-[#c35a23] hover:underline"
                >
                  Clear filters
                </button>
              )}
            </div>

            <div className="grid gap-3">
              {filteredMembers.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-black/15 bg-[#FAF8F4] p-10 text-center">
                  <p className="text-sm font-black">No members found</p>
                  <p className="mt-1 text-xs text-[#746F68]">
                    Try a different search, or invite the first member.
                  </p>
                </div>
              ) : (
                filteredMembers.map((member) => (
                  <article
                    key={member.id}
                    className="rounded-3xl border border-black/8 bg-[#FFFEFC] p-4 shadow-sm transition hover:border-[#FC7303]/30 hover:shadow-md"
                  >
                    <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_180px_160px] md:items-center">
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#F3EFE8] text-[#625C55]">
                          {member.role === "organization_admin" ? (
                            <ShieldCheck size={18} />
                          ) : member.role === "organization_creator" ? (
                            <GraduationCap size={18} />
                          ) : (
                            <UserCheck size={18} />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-black">
                            {member.name}
                          </p>
                          <p className="truncate font-mono text-[11px] text-[#746F68]">
                            {member.email}
                          </p>
                        </div>
                      </div>

                      <div>
                        <p className="text-[10px] font-black uppercase tracking-wide text-[#8A837A]">
                          Role
                        </p>
                        <p className="mt-1 text-xs font-black">
                          {roleLabel(member, org)}
                        </p>
                        <p className="text-[11px] font-semibold text-[#8A837A]">
                          {member.department || "General"}
                        </p>
                      </div>

                      <div className="md:text-right">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-black uppercase ring-1 ${statusTone(member.status)}`}
                        >
                          {member.status}
                        </span>
                        <p className="mt-2 text-[10px] font-bold text-[#746F68]">
                          AI: {(member.creditUsed || 0).toLocaleString()} /{" "}
                          {(member.creditAllocation || 0).toLocaleString()}
                        </p>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => {
                              setAllocationMember(member);
                              setAllocationValue(
                                String(member.creditAllocation || 0),
                              );
                            }}
                            className="mt-2 text-[10px] font-black text-[#d65e00] hover:underline"
                          >
                            Set allowance
                          </button>
                        )}
                        {isAdmin &&
                          (member.status === "invited" ||
                            member.status === "expired") && (
                            <div className="mt-2 flex justify-end gap-3">
                              <button
                                type="button"
                                onClick={() => void resendInvitation(member)}
                                className="inline-flex items-center gap-1 text-[10px] font-black text-[#16766a] hover:underline"
                              >
                                <RotateCcw size={11} /> Resend
                              </button>
                              <button
                                type="button"
                                onClick={() => void revokeInvitation(member)}
                                className="inline-flex items-center gap-1 text-[10px] font-black text-rose-600 hover:underline"
                              >
                                <Ban size={11} /> Revoke
                              </button>
                            </div>
                          )}
                      </div>
                    </div>
                  </article>
                ))
              )}
            </div>
          </div>

          {!isUsersPage && (
          <aside className="space-y-5">
            {isAdmin && (
              <LmsIntegrationSettings key={org.id} organization={org} onSaved={setOrg} />
            )}

            {isAdmin && (
              <div className="rounded-[2rem] border border-black/8 bg-white p-5 shadow-sm">
                <div className="mb-4 flex items-center gap-2">
                  <ShieldCheck size={18} className="text-emerald-700" />
                  <h2 className="text-lg font-black">Launch readiness</h2>
                </div>
                <div className="space-y-2">
                  {launchReadiness.map((item) => (
                    <div
                      key={item.label}
                      className="flex items-center justify-between rounded-2xl bg-[#FAF8F4] p-3"
                    >
                      <span className="text-xs font-bold text-[#625C55]">
                        {item.label}
                      </span>
                      <span
                        className={`rounded-full px-2 py-1 text-[10px] font-black uppercase ${item.ready ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}
                      >
                        {item.ready ? "Ready" : "Needs setup"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </aside>
          )}
        </section>
      </div>

      {isInviteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-[2rem] bg-white p-5 text-[#101010] shadow-2xl sm:p-6">
            <div className="mb-5 flex items-start justify-between gap-4 border-b border-black/8 pb-4">
              <div>
                <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[#FC7303]">
                  Invite member
                </p>
                <h3 className="mt-1 text-2xl font-black">
                  Assign workspace access
                </h3>
                <p className="mt-1 text-sm text-[#746F68]">{org.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setIsInviteModalOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#F2EEE7] text-[#625C55] transition hover:bg-[#E7DED2]"
                aria-label="Close invite modal"
              >
                <X size={18} />
              </button>
            </div>

            {inviteSuccess ? (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-bold text-emerald-800">
                <CheckCircle2 size={20} className="mb-2" />
                Invitation created. Users verify their email and accept the invitation before accessing the workspace.
              </div>
            ) : (
              <div className="grid gap-4 text-xs">
                <p className="text-[#69746e]">Users receive an invitation by email and sign in with Google or a one-time email code.</p>
                <label className="space-y-1.5 font-black">
                  Email address
                  <input
                    type="email"
                    value={inviteEmail}
                    onChange={(event) => setInviteEmail(event.target.value)}
                    placeholder="user@organization.edu"
                    className="h-11 w-full rounded-2xl border border-black/10 bg-[#FAF8F4] px-3 text-sm font-semibold outline-none focus:border-[#FC7303]"
                  />
                </label>

                <label className="space-y-1.5 font-black">
                  Full name
                  <input
                    value={inviteName}
                    onChange={(event) => setInviteName(event.target.value)}
                    placeholder="Dr. Alex Mercer"
                    className="h-11 w-full rounded-2xl border border-black/10 bg-[#FAF8F4] px-3 font-semibold outline-none focus:border-[#FC7303]"
                  />
                </label>

                <label className="space-y-1.5 font-black">
                  Department
                  <input
                    value={inviteDept}
                    onChange={(event) => setInviteDept(event.target.value)}
                    placeholder="Computer Science"
                    className="h-11 w-full rounded-2xl border border-black/10 bg-[#FAF8F4] px-3 font-semibold outline-none focus:border-[#FC7303]"
                  />
                </label>

                <label className="space-y-1.5 font-black">
                  Role
                  <select
                    value={inviteRole}
                    onChange={(event) =>
                      setInviteRole(event.target.value as typeof inviteRole)
                    }
                    className="h-11 w-full rounded-2xl border border-black/10 bg-[#FAF8F4] px-3 font-semibold outline-none focus:border-[#FC7303]"
                  >
                    {isAdmin && (
                      <option value="organization_creator">
                        {org.creatorTitle}
                      </option>
                    )}
                    {isAdmin && (
                      <option value="organization_admin">Administrator</option>
                    )}
                    <option value="organization_learner">
                      {org.learnerTitle}
                    </option>
                  </select>
                </label>

                <div className="flex justify-end gap-2 border-t border-black/8 pt-4">
                  <button
                    type="button"
                    onClick={() => setIsInviteModalOpen(false)}
                    className="h-11 rounded-2xl border border-black/10 px-4 text-xs font-black text-[#625C55] transition hover:bg-[#F8F4EE]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSendInvite()}
                    className="inline-flex h-11 items-center gap-2 rounded-2xl bg-[#FC7303] px-5 text-xs font-black text-white transition hover:bg-[#e36300]"
                  >
                    <Mail size={14} />
                    Assign role
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      {allocationMember && (
        <div className="fixed inset-0 z-[55] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <section className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl">
            <p className="text-[10px] font-black uppercase tracking-[0.13em] text-[#c35a23]">
              AI credit allowance
            </p>
            <h2 className="mt-1 text-lg font-extrabold">
              {allocationMember.name}
            </h2>
            <p className="mt-1 text-xs text-[#747d78]">
              Set the total number of shared workspace credits this member may
              spend. Already used:{" "}
              {(allocationMember.creditUsed || 0).toLocaleString()}.
            </p>
            <label className="mt-5 block text-xs font-bold text-[#56605b]">
              Lifetime allowance
              <input
                value={allocationValue}
                onChange={(event) =>
                  setAllocationValue(event.target.value.replace(/[^0-9]/g, ""))
                }
                inputMode="numeric"
                className="mt-1.5 h-11 w-full rounded-xl border border-[#dedbd4] bg-[#fbfaf7] px-3 text-sm font-bold outline-none focus:border-[#fc7303]"
              />
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAllocationMember(null)}
                className="h-10 rounded-xl border border-[#dedbd4] px-4 text-xs font-bold text-[#65706a]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void saveAllocation()}
                className="h-10 rounded-xl bg-[#17231f] px-4 text-xs font-extrabold text-white"
              >
                Save allowance
              </button>
            </div>
          </section>
        </div>
      )}
      {isArchiveOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <section className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl">
            <p className="text-[10px] font-black uppercase tracking-[0.13em] text-rose-600">
              Archive workspace
            </p>
            <h2 className="mt-1 text-lg font-extrabold">Archive {org.name}?</h2>
            <p className="mt-2 text-xs leading-relaxed text-[#747d78]">
              This immediately removes normal workspace access. Billing and
              audit records are retained for safety and compliance.
            </p>
            <label className="mt-5 block text-xs font-bold text-[#56605b]">
              Type <strong>{org.name}</strong> to confirm
              <input
                value={archiveConfirmation}
                onChange={(event) => setArchiveConfirmation(event.target.value)}
                className="mt-1.5 h-11 w-full rounded-xl border border-[#dedbd4] bg-[#fbfaf7] px-3 text-sm font-semibold outline-none focus:border-rose-500"
              />
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsArchiveOpen(false)}
                className="h-10 rounded-xl border border-[#dedbd4] px-4 text-xs font-bold text-[#65706a]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={archiveConfirmation !== org.name}
                onClick={() => void archiveWorkspace()}
                className="h-10 rounded-xl bg-rose-600 px-4 text-xs font-extrabold text-white disabled:opacity-50"
              >
                Archive workspace
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
