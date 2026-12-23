import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Building2, ChevronDown, Loader2, Mail, Search, RefreshCw, ShieldCheck, Trash2, UserCog, Users } from "lucide-react";
import { createPlatformUser, resendPlatformUserWelcome, fetchPlatformUserDirectory, fetchPlatformInvitations, revokePlatformInvitation, deletePlatformUser, type PlatformOverview, updatePlatformUser, type PlatformOrganizationSummary, type PlatformUserSummary } from "../../../../../packages/infrastructure/src/client/platformAdminService";
import { PlatformDeleteModal } from "./components/PlatformDeleteModal";

const roleOptions = [
  ['individual_creator', 'Individual creator'], ['individual_learner', 'Individual learner'],
  ['organization_admin', 'Organization admin'], ['organization_creator', 'Organization creator'],
  ['organization_support', 'Organization support'], ['organization_learner', 'Organization learner'],
  ['platform_support', 'Platform support'], ['platform_admin', 'Platform admin'],
] as const;
const emptyUserForm = { displayName: '', email: '', accountRole: 'individual_creator' as import('../../../../../packages/domain/src/auth/accountAccess').AccountRole, orgId: '', reason: '' };

export function PlatformUserDirectoryScreen() {
  const [users, setUsers] = useState<PlatformUserSummary[]>([]);
  const [organizations, setOrganizations] = useState<
    Array<Pick<PlatformOrganizationSummary, 'id' | 'name'>>
  >([]);
  const [invitations, setInvitations] = useState<PlatformOverview["invitations"]>([]);
  const [revokingInvitation, setRevokingInvitation] = useState<PlatformOverview['invitations'][number] | null>(null);
  const [invitationStatus, setInvitationStatus] = useState('all');
  const visibleInvitations = invitations.filter(invitation => invitationStatus === 'all' ||
    (invitationStatus === 'pending' && ['sent', 'pending', 'invited'].includes(invitation.status)) ||
    (invitationStatus === 'accepted' && ['accepted', 'redeemed'].includes(invitation.status)) ||
    invitationStatus === invitation.status);
  const [userDialog, setUserDialog] = useState<'create' | PlatformUserSummary | null>(null);
  const [userForm, setUserForm] = useState(emptyUserForm);
  const [userSaving, setUserSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [resendingUid, setResendingUid] = useState<string | null>(null);
  const [userError, setUserError] = useState<string | null>(null);
  const openUserDialog = (user: 'create' | PlatformUserSummary) => {
    setUserError(null);
    setUserForm(user === 'create' ? { ...emptyUserForm } : { ...emptyUserForm, displayName: user.displayName, email: user.email, accountRole: user.accountRole, orgId: user.orgId || '' });
    setUserDialog(user);
  };
  const saveUser = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!userDialog || userSaving) return;
    setUserSaving(true); setUserError(null);
    const orgId = userForm.accountRole.startsWith('organization_') ? userForm.orgId : null;
    try {
      if (userDialog === 'create') {
        const result = await createPlatformUser({ ...userForm, orgId });
        setNotice(result?.emailSent ? 'User created. A welcome email has been sent. They can sign in with Google or a one-time email code.' : 'User created, but the welcome email could not be sent. Use Resend welcome email on their account to retry.');
      }
      else await updatePlatformUser(userDialog.uid, { accountRole: userForm.accountRole, orgId, reason: userForm.reason });
      setUserDialog(null); setUserForm({ ...emptyUserForm }); await load();
    } catch (reason) { setUserError(reason instanceof Error ? reason.message : 'Unable to save user.'); }
    finally { setUserSaving(false); }
  };
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingUser, setDeletingUser] = useState<PlatformUserSummary | null>(null);
  const [creditUser, setCreditUser] = useState<PlatformUserSummary | null>(null);
  const [creditAdjustment, setCreditAdjustment] = useState('');
  const [creditReason, setCreditReason] = useState('');
  const [creditSaving, setCreditSaving] = useState(false);
  const changeCredits = async (user: PlatformUserSummary) => {
    setCreditUser(user); setCreditAdjustment(''); setCreditReason('');
  };
  const saveCredits = async () => {
    if (!creditUser || !creditReason.trim()) return;
    const amount = Number(creditAdjustment);
    if (!Number.isInteger(amount) || amount === 0) return;
    setCreditSaving(true);
    try { await updatePlatformUser(creditUser.uid, { creditAdjustment: amount, reason: creditReason }); setCreditUser(null); await load(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to update credits.'); }
    finally { setCreditSaving(false); }
  };

  const [invitationsLoading, setInvitationsLoading] = useState(true);
  const [invitationsError, setInvitationsError] = useState<string | null>(null);
  const mounted = useRef(false), directoryRevision = useRef(0), invitationRevision = useRef(0);
  const loadInvitations = useCallback(async () => {
    if (!mounted.current) return;
    const revision = ++invitationRevision.current;
    setInvitationsLoading(true); setInvitationsError(null);
    try {
      const invitations = await fetchPlatformInvitations();
      if (mounted.current && revision === invitationRevision.current) setInvitations(invitations);
    } catch (reason) {
      if (mounted.current && revision === invitationRevision.current) setInvitationsError(reason instanceof Error ? reason.message : 'Unable to load invitations.');
    } finally { if (mounted.current && revision === invitationRevision.current) setInvitationsLoading(false); }
  }, []);
  const load = useCallback(async () => {
    if (!mounted.current) return;
    const revision = ++directoryRevision.current;
    setLoading(true); setError(null);
    void loadInvitations();
    try {
      const directory = await fetchPlatformUserDirectory();
      if (mounted.current && revision === directoryRevision.current) { setUsers(directory.users); setOrganizations(directory.organizations); }
    } catch (reason) {
      if (mounted.current && revision === directoryRevision.current) setError(reason instanceof Error ? reason.message : 'Unable to load users.');
    } finally { if (mounted.current && revision === directoryRevision.current) setLoading(false); }
  }, [loadInvitations]);
  useEffect(() => {
    mounted.current = true; void load();
    return () => { mounted.current = false; ++directoryRevision.current; ++invitationRevision.current; };
  }, [load]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return term
      ? users.filter((user) =>
          `${user.displayName} ${user.email} ${user.accountRole} ${user.accountScope}`
            .toLowerCase()
            .includes(term),
        )
      : users;
  }, [query, users]);
  const platformAccounts = filtered.filter((user) => user.accountScope === "platform");
  const personal = filtered.filter(
    (user) => user.accountScope !== "platform" && (!user.orgId || user.accountScope === "individual"),
  );
  const organizationGroups = useMemo(() => {
    const byOrganization = new Map<string, PlatformUserSummary[]>();
    for (const user of filtered) if (user.orgId) { const group = byOrganization.get(user.orgId) || []; group.push(user); byOrganization.set(user.orgId, group); }
    return organizations.map(organization => ({ organization, users: byOrganization.get(organization.id) || [] })).filter(group => group.users.length > 0);
  }, [organizations, filtered]);

  const toggleStatus = async (user: PlatformUserSummary) => {
    const next = user.status === "suspended" ? "active" : "suspended";
    const reason = window.prompt(
      `Reason for ${next === "active" ? "reactivating" : "suspending"} this account:`,
    );
    if (!reason) return;
    try { await updatePlatformUser(user.uid, { accessStatus: next, reason }); await load(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to update account status."); }
  };
  const renderUser = (user: PlatformUserSummary) => (
    <article
      key={user.uid}
      className="grid gap-4 p-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center"
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#eef5f1] text-[#28715a]">
          <UserCog size={17} />
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-extrabold">{user.displayName}</p>
          <p className="truncate text-xs text-[#69746e]">{user.email}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {<button type="button" disabled={resendingUid === user.uid} onClick={async () => { setResendingUid(user.uid); setError(null); try { await resendPlatformUserWelcome(user.uid); setNotice('Passwordless welcome email resent.'); await load(); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to resend welcome email.'); } finally { setResendingUid(null); } }} className="rounded-full border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-800 disabled:opacity-50">{resendingUid === user.uid ? 'Sending?' : user.welcomeEmailStatus === 'failed' ? 'Email failed ? Resend welcome email' : 'Resend welcome email'}</button>}
            <span className="rounded-full bg-[#f4f2ed] px-2 py-0.5 text-[10px] font-bold">
              {user.accountRole}
            </span>
            <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-700">
              {user.accountScope}
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${user.status === "suspended" ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700"}`}
            >
              {user.status}
            </span>
          </div>
        </div>
      </div>
      {user.accountRole === "platform_admin" ? (
        <div className="flex flex-wrap items-center gap-2"><span className="text-xs font-bold text-[#7a847e]">Platform admin · protected account</span><button type="button" onClick={() => void changeCredits(user)} className="h-9 rounded-xl border border-amber-200 bg-amber-50 px-3 text-[11px] font-extrabold text-amber-800">Credits: {user.credits} · Edit</button></div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => openUserDialog(user)} className="h-9 rounded-xl border border-[#dedbd4] bg-white px-3 text-[11px] font-extrabold">Edit access</button>
          <button
            type="button"
            onClick={() => void toggleStatus(user)}
            className="h-9 rounded-xl border border-[#dedbd4] bg-white px-3 text-[11px] font-extrabold"
          >
            {user.status === "suspended" ? "Reactivate" : "Suspend"}
          </button>
          <button type="button" onClick={() => void changeCredits(user)} className="h-9 rounded-xl border border-amber-200 bg-amber-50 px-3 text-[11px] font-extrabold text-amber-800">Credits: {user.credits} · Edit</button>
          <button type="button" onClick={() => setDeletingUser(user)} className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-rose-200 px-3 text-[11px] font-extrabold text-rose-700 hover:bg-rose-50"><Trash2 size={13} />Delete</button>
        </div>
      )}
    </article>
  );
  const renderGroup = (
    title: string,
    subtitle: string,
    groupUsers: PlatformUserSummary[],
    icon: React.ReactNode,
  ) =>
    title === "Personal accounts" ? (
      renderPersonalAccordion()
    ) : (
      <section className="overflow-hidden rounded-3xl border border-[#e6e2db] bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-[#ece8e1] p-5">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f3f7f4] text-[#28715a]">
              {icon}
            </span>
            <div>
              <h2 className="text-lg font-extrabold">{title}</h2>
              <p className="mt-1 text-xs text-[#78817c]">{subtitle}</p>
            </div>
          </div>
          <span className="rounded-full bg-[#f4f2ed] px-2.5 py-1 text-[10px] font-black">
            {groupUsers.length}
          </span>
        </div>
        <div className="divide-y divide-[#efebe5]">
          {groupUsers.map(renderUser)}
        </div>
      </section>
    );
  const renderPersonalAccordion = () => (
    <details open className="group">
      <summary className="flex cursor-pointer list-none items-center justify-between rounded-3xl border border-[#e6e2db] bg-white p-5 shadow-sm">
        <span className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f3f7f4] text-[#28715a]">
            <Users size={17} />
          </span>
          <span>
            <span className="block text-lg font-extrabold">
              Personal accounts
            </span>
            <span className="mt-1 block text-xs text-[#78817c]">
              Users without an organization workspace · {personal.length}{" "}
              account{personal.length === 1 ? "" : "s"}
            </span>
          </span>
        </span>
        <ChevronDown
          size={18}
          className="transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="mt-3">
        {renderGroup(
          "Personal users",
          "Personal accounts and their current access",
          personal,
          <Users size={17} />,
        )}
      </div>
    </details>
  );

  return (
    <main className="min-h-screen bg-[#f6f3ee] px-4 py-5 text-[#17231f] sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-5">
        <header className="rounded-[2rem] bg-[#17231f] p-6 text-white shadow-xl sm:p-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-[10px] font-black uppercase tracking-[0.13em] text-[#a8ded1]">
                <ShieldCheck size={13} /> Platform administration
              </span>
              <h1 className="mt-3 text-3xl font-black tracking-tight">
                Users & invitations
              </h1>
              <a href="#platform-invitations" className="mt-2 inline-flex text-sm font-semibold text-[#375943] underline">Manage invitations</a>
              <p className="mt-2 max-w-xl text-sm leading-6 text-white/65">
                One aggregated view of every creator, learner, and invitation across the platform.
              </p>
            </div>
            <button type="button" onClick={() => openUserDialog('create')} disabled={loading} className="h-11 rounded-xl bg-[#fc7303] px-5 text-sm font-extrabold text-white disabled:opacity-50">Create user</button>
          </div>
        </header>
        <div className="flex flex-col gap-3 rounded-2xl border border-[#e6e2db] bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs font-bold text-[#69746e]">
            {filtered.length} of {users.length} accounts shown · {invitationsLoading ? 'Loading invitations...' : invitationsError ? 'Invitations unavailable' : `${invitations.length} invitations`}
          </p>
          <button type="button" disabled={loading} onClick={() => void load()} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border px-3 text-xs font-bold"><RefreshCw size={14} />Refresh directory</button>
          <label className="flex h-10 items-center gap-2 rounded-xl border border-[#dedbd4] bg-[#fbfaf7] px-3 text-[#7d8581]">
            <Search size={14} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search name, email, role"
              className="w-full bg-transparent text-xs outline-none sm:w-64"
            />
          </label>
        </div>
        {notice && <p role="status" className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs font-bold text-sky-800">{notice}</p>}
        {error && (
          <p role="alert" className="rounded-xl bg-rose-50 p-3 text-xs font-bold text-rose-700">
            {error}
          </p>
        )}
        {loading ? (
          <div className="flex justify-center rounded-3xl border border-[#e6e2db] bg-white p-12 text-xs font-bold text-[#77817b]">
            <Loader2 size={16} className="mr-2 animate-spin" /> Loading users…
          </div>
        ) : (
          <>
            {platformAccounts.length > 0 &&
              renderGroup(
                "Platform accounts",
                "Protected platform administrators and platform support",
                platformAccounts,
                <ShieldCheck size={17} />,
              )}
            {personal.length > 0 &&
              renderGroup(
                "Personal accounts",
                "Users without an organization workspace",
                personal,
                <Users size={17} />,
              )}
            {organizationGroups.map(({ organization, users: groupUsers }) => (
              <details key={organization.id} open className="group">
                <summary className="flex cursor-pointer list-none items-center justify-between rounded-3xl border border-[#e6e2db] bg-white p-5 shadow-sm">
                  <span className="flex items-center gap-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#edf5fb] text-sky-700">
                      <Building2 size={17} />
                    </span>
                    <span>
                      <span className="block text-lg font-extrabold">
                        {organization.name}
                      </span>
                      <span className="mt-1 block text-xs text-[#78817c]">
                        Organization workspace · {groupUsers.length} member
                        {groupUsers.length === 1 ? "" : "s"}
                      </span>
                    </span>
                  </span>
                  <ChevronDown
                    size={18}
                    className="transition-transform group-open:rotate-180"
                  />
                </summary>
                <div className="mt-3">
                  {renderGroup(
                    "Workspace members",
                    "Organization users and their current access",
                    groupUsers,
                    <Users size={17} />,
                  )}
                </div>
              </details>
            ))}
            {!platformAccounts.length && !personal.length && !organizationGroups.length && (
              <p className="rounded-3xl border border-dashed border-[#d9d5ce] bg-white p-12 text-center text-xs text-[#858c87]">
                No users match this search.
              </p>
            )}
            <section id="platform-invitations" aria-labelledby="platform-invitations-title" className="scroll-mt-24 overflow-hidden rounded-2xl border border-[#e6e2db] bg-white">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ece8e1] p-4">
                <h2 id="platform-invitations-title" className="flex items-center gap-2 text-lg font-bold"><Mail size={17} aria-hidden="true" />Invitations</h2>
                <label className="flex items-center gap-2 text-sm font-semibold">Status
                  <select value={invitationStatus} onChange={event => setInvitationStatus(event.target.value)} className="min-h-10 rounded-lg border px-2">
                    <option value="all">All statuses</option><option value="pending">Pending</option><option value="accepted">Accepted</option>
                    <option value="expired">Expired</option><option value="revoked">Revoked</option><option value="failed">Failed</option>
                  </select>
                </label>
              </div>
              {invitationsLoading ? <p role="status" className="p-4 text-sm">Loading invitations...</p> :
                invitationsError ? <p role="alert" className="p-4 text-sm text-rose-700">{invitationsError} <button type="button" onClick={() => void loadInvitations()} className="font-bold underline">Retry invitations</button></p> :
                visibleInvitations.length ? <div className="divide-y divide-[#efebe5]">{visibleInvitations.map(invitation => {
                  const status = invitation.status === 'redeemed' ? 'Accepted' : invitation.status === 'invited' ? 'Pending' : invitation.status;
                  const canRevoke = ['invited', 'sent', 'pending', 'expired', 'failed'].includes(invitation.status);
                  return <article key={`${invitation.type}-${invitation.organizationId}-${invitation.id}`} className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <div className="min-w-0">
                      <p className="break-words text-sm font-bold">{invitation.name}</p>
                      <p className="break-all text-xs text-[#69746e]">{invitation.email}</p>
                      <p className="mt-1 text-xs text-[#69746e]">{invitation.type === 'lesson' ? 'Lesson invitation' : 'Organization invitation'} ? {invitation.organizationName}{invitation.createdAt > 0 && ` ? ${new Date(invitation.createdAt).toLocaleDateString()}`}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-bold capitalize ${status.toLowerCase() === 'accepted' ? 'bg-emerald-100 text-emerald-900' : status === 'revoked' || status === 'failed' ? 'bg-rose-50 text-rose-800' : 'bg-amber-50 text-amber-900'}`}>{status}</span>
                      {canRevoke && <button type="button" onClick={() => setRevokingInvitation(invitation)} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-rose-200 px-2.5 text-xs font-bold text-rose-800 hover:bg-rose-50"><Trash2 size={14} aria-hidden="true" />Delete invitation</button>}
                    </div>
                  </article>;
                })}</div> : <p className="p-5 text-sm text-[#69746e]">{invitations.length ? 'No invitations match this status.' : 'No invitations.'}</p>}
            </section>
          </>
        )}
      </div>
      {userDialog && <div className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-black/55 p-4 backdrop-blur-sm">
        <form onSubmit={saveUser} role="dialog" aria-modal="true" aria-labelledby="platform-user-dialog-title" className="my-auto max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl">
          <h2 id="platform-user-dialog-title" className="text-xl font-extrabold">{userDialog === 'create' ? 'Create user' : 'Edit user access'}</h2>
          <p className="mt-2 text-xs text-[#69746e]">{userDialog === 'create' ? 'Create an account and email a passwordless sign-in button. Role and organization are assigned here.' : `${userForm.displayName} ? ${userForm.email}`}</p>
          {userDialog === 'create' && <>
            <label className="mt-4 block text-xs font-bold">Full name<input autoFocus required maxLength={160} value={userForm.displayName} onChange={e => setUserForm({ ...userForm, displayName: e.target.value })} className="mt-1 h-11 w-full rounded-xl border border-[#dedbd4] px-3 text-sm" /></label>
            <label className="mt-4 block text-xs font-bold">Email<input required type="email" value={userForm.email} onChange={e => setUserForm({ ...userForm, email: e.target.value })} className="mt-1 h-11 w-full rounded-xl border border-[#dedbd4] px-3 text-sm" /></label>

          </>}
          <label className="mt-4 block text-xs font-bold">Role<select value={userForm.accountRole} onChange={e => setUserForm({ ...userForm, accountRole: e.target.value as typeof userForm.accountRole, orgId: e.target.value.startsWith('organization_') ? userForm.orgId : '' })} className="mt-1 h-11 w-full rounded-xl border border-[#dedbd4] bg-white px-3 text-sm">{roleOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          {userDialog === 'create' && userForm.accountRole === 'platform_support' && <p className="mt-2 text-xs text-[#69746e]">Platform support receives a welcome email and signs in with Google or an email code. No organization is assigned; their home is the support workspace.</p>}
          {userForm.accountRole.startsWith('organization_') && <label className="mt-4 block text-xs font-bold">Organization<select required value={userForm.orgId} onChange={e => setUserForm({ ...userForm, orgId: e.target.value })} className="mt-1 h-11 w-full rounded-xl border border-[#dedbd4] bg-white px-3 text-sm"><option value="">Select organization</option>{organizations.map(org => <option key={org.id} value={org.id}>{org.name}</option>)}</select></label>}
          <label className="mt-4 block text-xs font-bold">Reason<textarea required value={userForm.reason} onChange={e => setUserForm({ ...userForm, reason: e.target.value })} rows={2} className="mt-1 w-full rounded-xl border border-[#dedbd4] p-3 text-sm" /></label>
          {userError && <p role="alert" className="mt-3 text-sm text-rose-700">{userError}</p>}
          <div className="mt-5 flex justify-end gap-2"><button type="button" disabled={userSaving} onClick={() => { setUserDialog(null); setUserForm({ ...emptyUserForm }); }} className="h-10 rounded-xl border border-[#dedbd4] px-4 text-xs font-bold">Cancel</button><button type="submit" disabled={userSaving || !userForm.reason.trim() || (userForm.accountRole.startsWith('organization_') && !userForm.orgId)} className="h-10 rounded-xl bg-[#17231f] px-4 text-xs font-extrabold text-white disabled:opacity-50">{userSaving ? 'Saving?' : userDialog === 'create' ? 'Create user' : 'Save access'}</button></div>
        </form>
      </div>}
      <PlatformDeleteModal open={Boolean(revokingInvitation)} action="revoke" title={`Delete invitation for ${revokingInvitation?.email || 'this recipient'}?`}
        description="The invitation link will stop working. Its status will show as Revoked in invitation history."
        confirmLabel="Revoke invitation" onClose={() => setRevokingInvitation(null)} onConfirm={async reason => {
          if (!revokingInvitation) return;
          await revokePlatformInvitation(revokingInvitation, reason);
          setInvitationStatus('all');
          await loadInvitations();
        }} />
      <PlatformDeleteModal open={Boolean(deletingUser)} title={`Delete ${deletingUser?.displayName || deletingUser?.email || 'user'}?`} description="This removes the VLearn profile and blocks further VLearn access. The person keeps their Academy account." onClose={() => setDeletingUser(null)} onConfirm={async (reason) => { if (!deletingUser) return; await deletePlatformUser(deletingUser.uid, reason); await load(); }} />
      {creditUser && <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"><section className="w-full max-w-md rounded-3xl bg-white p-5 shadow-2xl"><h2 className="text-lg font-extrabold">Manage AI credits</h2><p className="mt-1 text-xs text-[#69746e]">{creditUser.displayName} currently has <strong>{creditUser.credits}</strong> credits. Use a negative number to remove credits.</p><label className="mt-5 block text-xs font-bold text-[#56605b]">Credit adjustment<input autoFocus inputMode="numeric" value={creditAdjustment} onChange={(event) => setCreditAdjustment(event.target.value.replace(/[^-0-9]/g, ''))} placeholder="e.g. 25 or -10" className="mt-1.5 h-11 w-full rounded-xl border border-[#dedbd4] bg-[#fbfaf7] px-3 text-sm font-bold outline-none focus:border-[#fc7303]" /></label><label className="mt-3 block text-xs font-bold text-[#56605b]">Reason<textarea value={creditReason} onChange={(event) => setCreditReason(event.target.value)} rows={3} placeholder="Why are these credits being changed?" className="mt-1.5 w-full rounded-xl border border-[#dedbd4] bg-[#fbfaf7] p-3 text-sm outline-none focus:border-[#fc7303]" /></label><div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => setCreditUser(null)} className="h-10 rounded-xl border border-[#dedbd4] px-4 text-xs font-bold text-[#65706a]">Cancel</button><button type="button" onClick={() => void saveCredits()} disabled={creditSaving || !creditReason.trim() || !Number.isInteger(Number(creditAdjustment)) || Number(creditAdjustment) === 0} className="h-10 rounded-xl bg-[#17231f] px-4 text-xs font-extrabold text-white disabled:opacity-50">{creditSaving ? 'Saving…' : 'Save credits'}</button></div></section></div>}
    </main>
  );
}
