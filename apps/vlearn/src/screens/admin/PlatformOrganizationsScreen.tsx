import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Building2, CheckCircle2, Loader2, Plus, RefreshCw, Search, Trash2, UsersRound, X } from "lucide-react";
import { useRouter } from "../../../../../packages/legacy-shared/src/app/providers/RouterProvider";
import { fetchPlatformOrganizations, deletePlatformOrganization, updatePlatformTenantStatus, type PlatformOrganizationSummary } from "../../../../../packages/infrastructure/src/client/platformAdminService";
import { WorkspaceInvitationRecovery } from "./components/WorkspaceInvitationRecovery";
import { PlatformDeleteModal } from "./components/PlatformDeleteModal";

export function PlatformOrganizationsScreen() {
  const { navigate } = useRouter();
  const [organizations, setOrganizations] = useState<
    PlatformOrganizationSummary[]
  >([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingOrganization, setDeletingOrganization] = useState<PlatformOrganizationSummary | null>(null);

  const mounted = useRef(false);
  const loadRevision = useRef(0);
  const load = useCallback(async () => {
    if (!mounted.current) return;
    const revision = ++loadRevision.current;
    setLoading(true);
    setError(null);
    try {
      const organizations = await fetchPlatformOrganizations();
      if (mounted.current && revision === loadRevision.current) setOrganizations(organizations);
    } catch (reason) {
      if (mounted.current && revision === loadRevision.current) setError(
        reason instanceof Error
          ? reason.message
          : "Unable to load organizations.",
      );
    } finally {
      if (mounted.current && revision === loadRevision.current) setLoading(false);
    }
  }, []);
  useEffect(() => {
    mounted.current = true; void load();
    return () => { mounted.current = false; ++loadRevision.current; };
  }, [load]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return term
      ? organizations.filter((organization) =>
          `${organization.name} ${organization.adminEmail} ${organization.id} ${organization.type}`
            .toLowerCase()
            .includes(term),
        )
      : organizations;
  }, [organizations, query]);
  const showFirstOrganization = !loading && !error && organizations.length === 0;

  const changeStatus = async (
    organization: PlatformOrganizationSummary,
    status: PlatformOrganizationSummary["control"]["status"],
  ) => {
    const reason = window.prompt(
      `Reason for marking ${organization.name} as ${status.replace("_", " ")}:`,
    );
    if (!reason) return;
    try {
      await updatePlatformTenantStatus(organization.id, status, reason);
      await load();
    } catch (operationError) {
      setError(
        operationError instanceof Error
          ? operationError.message
          : "Unable to update organization status.",
      );
    }
  };

  return (
    <main className="min-h-screen bg-[#f6f3ee] px-4 py-5 text-[#17231f] sm:px-6 lg:px-8">
      <h1 className="sr-only">Platform organizations</h1>
      <div className="mx-auto max-w-7xl space-y-5">
        <WorkspaceInvitationRecovery />
        {organizations.length > 0 && <div className="flex flex-col gap-3 rounded-2xl border border-[#e6e2db] bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs font-bold text-[#69746e]">
            {filtered.length} of {organizations.length} organizations shown
          </p>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <button type="button" disabled={loading} onClick={() => void load()} className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold"><RefreshCw size={14} />Refresh organizations</button>
            <label className="flex h-10 items-center gap-2 rounded-xl border border-[#dedbd4] bg-[#fbfaf7] px-3 text-[#7d8581]">
              <Search size={14} />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search organization or admin"
                className="w-full bg-transparent text-xs outline-none sm:w-64"
              />
            </label>
            <button type="button" onClick={() => navigate("/app/org/onboard")} className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#fc7303] px-4 text-xs font-extrabold text-white hover:bg-[#e96600]">
              <Plus size={15} /> Create organization
            </button>
          </div>
        </div>}
        {error && (
          <p role="alert" className="rounded-xl bg-rose-50 p-3 text-xs font-bold text-rose-700">
            {error}
          </p>
        )}
        {loading ? (
          <div className="flex justify-center rounded-3xl border border-[#e6e2db] bg-white p-12 text-xs font-bold text-[#77817b]">
            <Loader2 size={16} className="mr-2 animate-spin" /> Loading
            organizations…
          </div>
        ) : error && organizations.length === 0 ? (
          <button type="button" onClick={() => void load()} className="rounded-xl border border-[#dedbd4] bg-white px-4 py-2.5 text-xs font-extrabold text-[#40554d] hover:bg-[#f7f5ef]">Try loading again</button>
        ) : showFirstOrganization ? (
          <section className="overflow-hidden rounded-[2rem] border border-[#e4e7df] bg-white shadow-[0_18px_60px_rgba(25,45,35,0.07)]" data-testid="organizations-first-workspace">
            <div className="grid lg:grid-cols-[minmax(0,1.1fr)_minmax(320px,0.9fr)]">
              <div className="flex flex-col justify-center px-6 py-10 sm:px-10 sm:py-14 lg:px-14 lg:py-20">
                <span className="inline-flex w-fit items-center gap-2 rounded-full bg-[#e8f4ee] px-3 py-1.5 text-[11px] font-extrabold text-[#16766a]">
                  <Building2 size={14} /> Your first organization
                </span>
                <h2 className="mt-6 max-w-xl text-3xl font-black tracking-[-0.045em] text-[#17231f] sm:text-4xl lg:text-5xl">
                  Bring your team into one workspace.
                </h2>
                <p className="mt-4 max-w-lg text-sm leading-7 text-[#66736c] sm:text-base">
                  Create an organization to manage its members, lessons, learner assignments, and credits from one place.
                </p>
                <button type="button" onClick={() => navigate("/app/org/onboard")} className="mt-8 inline-flex min-h-12 w-full items-center justify-center gap-2 self-start rounded-xl bg-[#fc7303] px-5 text-sm font-extrabold text-white shadow-[0_10px_24px_rgba(252,115,3,0.2)] transition hover:bg-[#e96600] sm:w-auto">
                  <Plus size={18} /> Create your first organization <ArrowRight size={16} />
                </button>
                <p className="mt-4 text-xs font-medium text-[#86918a]">Your organizations will appear here once created.</p>
              </div>
              <div className="relative overflow-hidden bg-[#17372f] px-6 py-10 text-white sm:px-10 lg:px-9 lg:py-14">
                <div className="absolute -right-16 -top-20 h-64 w-64 rounded-full bg-[#3d9278]/25 blur-3xl" aria-hidden="true" />
                <div className="absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-[#fc7303]/20 blur-3xl" aria-hidden="true" />
                <p className="relative text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#a7d5c4]">One place to manage your team</p>
                <div className="relative mt-6 space-y-3">
                  <div className="flex items-start gap-4 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#fc7303] text-white"><Building2 size={19} /></span>
                    <div><p className="text-sm font-extrabold">Set up the workspace</p><p className="mt-1 text-xs leading-5 text-white/65">Add its name, administrator, and identity.</p></div>
                  </div>
                  <div className="flex items-start gap-4 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#297c68] text-white"><UsersRound size={19} /></span>
                    <div><p className="text-sm font-extrabold">Bring in creators</p><p className="mt-1 text-xs leading-5 text-white/65">Invite the people who will build and manage lessons.</p></div>
                  </div>
                  <div className="flex items-start gap-4 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#297c68] text-white"><CheckCircle2 size={19} /></span>
                    <div><p className="text-sm font-extrabold">Manage learning</p><p className="mt-1 text-xs leading-5 text-white/65">Track workspace access, lessons, and credits.</p></div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        ) : filtered.length === 0 && organizations.length > 0 ? (
          <div className="rounded-3xl border border-[#e6e2db] bg-white px-6 py-12 text-center shadow-sm">
            <Search size={22} className="mx-auto text-[#89938c]" />
            <h2 className="mt-3 text-base font-extrabold">No organizations match your search</h2>
            <p className="mt-1 text-sm text-[#77817b]">Try a name, administrator email, or organization ID.</p>
            <button type="button" onClick={() => setQuery("")} className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl border border-[#d6ddd6] px-4 text-xs font-extrabold text-[#245448] hover:bg-[#f4faf6]"><X size={14} /> Clear search</button>
          </div>
        ) : (
          <section className="overflow-hidden rounded-3xl border border-[#e6e2db] bg-white shadow-sm">
            <div className="divide-y divide-[#efebe5]">
              {filtered.map((organization) => (
                <article
                  key={organization.id}
                  className="grid gap-5 p-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#f1eee8] text-[#495852]">
                      <Building2 size={19} />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="truncate text-sm font-extrabold">
                          {organization.name}
                        </h2>
                        <span className="rounded-full bg-[#f4f2ed] px-2 py-0.5 text-[9px] font-black uppercase tracking-wide text-[#727a76]">
                          {organization.type.replace("_", " ")}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[9px] font-black uppercase ${organization.control.status === "active" ? "bg-emerald-50 text-emerald-700" : organization.control.status === "suspended" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-700"}`}
                        >
                          {organization.control.status.replace("_", " ")}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-xs text-[#6e7772]">
                        Admin: {organization.adminEmail || "Not assigned"}
                      </p>
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        <span className="rounded-full bg-[#f5f3ee] px-2 py-0.5 text-[10px] font-bold text-[#65706a]">
                          {organization.control.seatLimit === null
                            ? "Seats not set"
                            : `${organization.control.seatLimit.toLocaleString()} seats`}
                        </span>
                        <span className="rounded-full bg-[#f5f3ee] px-2 py-0.5 text-[10px] font-bold text-[#65706a]">
                          {organization.control.creditBalance.toLocaleString()}{" "}
                          AI credits
                        </span>
                        {organization.integrations.ltiConfigured && (
                          <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-700">
                            LTI
                          </span>
                        )}
                        {organization.integrations.webhookConfigured && (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                            Webhook
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                    <select
                      aria-label={`Status for ${organization.name}`}
                      value={organization.control.status}
                      onChange={(event) =>
                        void changeStatus(
                          organization,
                          event.target
                            .value as PlatformOrganizationSummary["control"]["status"],
                        )
                      }
                      className="h-9 rounded-xl border border-[#dedbd4] bg-white px-2 text-[11px] font-bold"
                    >
                      <option value="active">Active</option>
                      <option value="pending_setup">Pending setup</option>
                      <option value="suspended">Suspended</option>
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        navigate(
                          `/app/org/admin?orgId=${encodeURIComponent(organization.id)}` as never,
                        )
                      }
                      className="h-9 rounded-xl bg-[#ff6b22] px-3 text-[11px] font-extrabold text-white"
                    >
                      Manage workspace
                    </button>
                    <button type="button" onClick={() => setDeletingOrganization(organization)} className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 text-[11px] font-extrabold text-rose-700 hover:bg-rose-50"><Trash2 size={13} />Delete</button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}
      </div>
      <PlatformDeleteModal open={Boolean(deletingOrganization)} title={`Delete ${deletingOrganization?.name || 'organization'}?`} description="This permanently removes the workspace, its member records, tenant controls, published deployments, invitations, learner sessions, assessment attempts, and certificates." onClose={() => setDeletingOrganization(null)} onConfirm={async (reason) => { if (!deletingOrganization) return; await deletePlatformOrganization(deletingOrganization.id, reason); await load(); }} />
    </main>
  );
}
