import { useEffect, useState, useSyncExternalStore } from 'react';
import { useAuth } from '../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { ACCOUNT_ROLES, type AccountRole } from '../../../packages/domain/src/auth/accountAccess';
import { useRouter } from '../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { OrganizationCreate } from './OrganizationCreate';
import { OrganizationDetail } from './OrganizationDetail';
import { Building2, GraduationCap, LayoutDashboard, Plus, Users } from 'lucide-react';

type Member = { uid: string; email: string; displayName: string; role: AccountRole; orgId: string; status: string };
type Directory = { users: Member[]; organizations: { id: string; name: string; type?: string; adminName?: string; adminEmail?: string; city?: string; country?: string; invitationStatus?: string }[]; canManage: boolean; truncated: boolean; nextCursor?: string | null };
export const roleLabel = (role: string) => role.split('_').map(word => word === 'creator' ? 'Teacher' : word[0].toUpperCase() + word.slice(1)).join(' ');

export function AcademyAccess() {
  const { user, accountAccess } = useAuth();
  const { route, navigate } = useRouter();
  const search = useSyncExternalStore(callback => { window.addEventListener('popstate', callback); return () => window.removeEventListener('popstate', callback); }, () => location.search, () => '');
  const selectedId = new URLSearchParams(search).get('organization');
  const platformArea = route === '/admin/platform' || route.startsWith('/admin/platform/');
  const view = route === '/admin/platform/organizations/new' ? 'create' : route === '/admin/platform/organizations' ? selectedId ? new URLSearchParams(search).get('edit') === '1' ? 'edit' : 'detail' : 'organizations' : route === '/admin/platform/users' ? 'learners' : platformArea ? 'overview' : 'people';
  const [data, setData] = useState<Directory>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [target, setTarget] = useState<Member>();
  const [role, setRole] = useState<AccountRole>('individual_learner');
  const [orgId, setOrgId] = useState('');
  const [status, setStatus] = useState('active');
  async function request<T>(path = '', body?: object, signal?: AbortSignal): Promise<T> {
    const response = await fetch('/api/academy-access' + path, { method: body ? 'POST' : 'GET', signal,
      headers: { Authorization: `Bearer ${await user!.getIdToken()}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || 'Unable to manage Academy access.');
    return result;
  }
  async function loadDirectory(signal?: AbortSignal) {
    const first = await request<Directory>('', undefined, signal);
    let cursor = first.nextCursor;
    const seen = new Set<string>();
    while (cursor) {
      if (seen.has(cursor)) throw new Error('Unable to load the complete directory. Please retry.');
      seen.add(cursor);
      const next = await request<Directory>(`?cursor=${encodeURIComponent(cursor)}`, undefined, signal);
      first.users.push(...next.users);
      cursor = next.nextCursor;
    }
    return { ...first, nextCursor: null, truncated: false };
  }
  useEffect(() => {
    const controller = new AbortController();
    setData(undefined);
    void loadDirectory(controller.signal).then(setData).catch(reason => { if (!controller.signal.aborted) setError(reason.message); });
    return () => controller.abort();
  }, [user?.uid, accountAccess.role, accountAccess.orgId, selectedId]);
  const platform = accountAccess.role === 'platform_admin';
  const roles = platform ? ACCOUNT_ROLES : ACCOUNT_ROLES.filter(value => value.startsWith('organization_'));
  async function save() {
    if (!target || busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await request(`/users/${encodeURIComponent(target.uid)}`, { role, orgId, status });
      setData(await loadDirectory()); setTarget(undefined); setNotice('Academy access updated. It will be checked on the next API request.');
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }
  const teachingRoles = ['individual_learner', 'organization_learner', 'individual_creator', 'organization_creator'];
  const people = (data?.users ?? []).filter(member => (view !== 'learners' || teachingRoles.includes(member.role)) &&
    (filter === 'all' || (filter === 'learners' ? member.role.endsWith('_learner') : member.role === filter)) &&
    `${member.displayName} ${member.email}`.toLowerCase().includes(query.toLowerCase()));
  return <main className={`academy-access-page${platformArea ? ' academy-admin-layout' : ''}`}>
    {platformArea && <aside className="academy-admin-sidebar"><p className="academy-eyebrow">PLATFORM ADMINISTRATION</p><nav aria-label="Platform administration">
      <a href="/admin/platform" aria-current={view === 'overview' ? 'page' : undefined}><LayoutDashboard size={18}/>Overview</a>
      <a href="/admin/platform/organizations" aria-current={['organizations', 'detail', 'edit'].includes(view) ? 'page' : undefined}><Building2 size={18}/>Organizations</a>
      <a href="/admin/platform/users" aria-current={view === 'learners' ? 'page' : undefined}><GraduationCap size={18}/>Learners &amp; teachers</a>
      {platform && <a href="/admin/platform/organizations/new" aria-current={view === 'create' ? 'page' : undefined}><Plus size={18}/>Create organization</a>}
    </nav><p>Manage people and organizations in Academy.</p></aside>}
    <div className="academy-admin-content">
    <header><p className="academy-eyebrow">ACADEMY ACCESS</p><h1>{view === 'create' ? 'Create organization' : view === 'detail' ? 'Organization details' : view === 'edit' ? 'Edit organization' : view === 'organizations' ? 'Organizations' : view === 'learners' ? 'Learners & teachers' : view === 'overview' ? 'Platform overview' : data?.canManage ? 'People & permissions' : 'Support directory'}</h1>
      <p>Signed in as {roleLabel(accountAccess.role)}. Roles and memberships here apply to Academy.</p></header>
    {error && <p role="alert" className="academy-message">{error} <button onClick={() => { setError(''); void loadDirectory().then(setData).catch(reason => setError(reason.message)); }}>Refresh directory</button></p>}
    {notice && <p role="status">{notice}</p>}
    {!data && !error && <p role="status">Loading people and permissions…</p>}
    {view === 'create' && platform && <OrganizationCreate create={details => request('/organizations', details)} done={() => navigate('/admin/platform/organizations?created=1')} />}
    {['detail', 'edit'].includes(view) && selectedId && (platform ? <OrganizationDetail key={`${selectedId}:${view}`} id={selectedId} editing={view === 'edit'} request={request}/> : <p role="alert">Only platform administrators can manage organization details.</p>)}
    {view === 'organizations' && data && <section>
      {new URLSearchParams(location.search).get('created') === '1' && <p role="status" className="academy-admin-success">Organization created successfully.</p>}
      {new URLSearchParams(search).get('deleted') === '1' && <p role="status" className="academy-admin-success">Organization deleted. Its organization access is now blocked.</p>}
      <div className="academy-access-toolbar"><p>{data.organizations.length} organizations</p>{platform && <a className="academy-button" href="/admin/platform/organizations/new">Create organization</a>}</div>
      <div className="academy-organization-grid">{data.organizations.map(org => <article key={org.id}><Building2 size={22}/><h2>{org.name}</h2><p>{org.type || 'Organization'}</p>{org.adminName && <p>{org.adminName}</p>}{org.adminEmail && <a href={`mailto:${org.adminEmail}`}>{org.adminEmail}</a>}<p>{[org.city, org.country].filter(Boolean).join(', ')}</p>
        {org.invitationStatus && <p>{org.invitationStatus === 'accepted' ? 'Organization administrator joined' : org.invitationStatus === 'sent' ? 'Admin invitation sent — awaiting acceptance' : org.invitationStatus === 'failed' ? 'Admin invitation could not be emailed. Check email configuration and resend.' : org.invitationStatus === 'not_sent' ? 'Contact email changed — resend the admin invitation.' : 'Admin invitation pending'}</p>}
        {platform && <div className="academy-organization-actions"><a href={`/admin/platform/organizations?organization=${org.id}`}>View</a><a href={`/admin/platform/organizations?organization=${org.id}&edit=1`}>Edit</a><a className="academy-delete-action" href={`/admin/platform/organizations?organization=${org.id}&delete=1`}>Delete</a></div>}
        {platform && org.adminEmail && org.invitationStatus !== 'accepted' && <button disabled={busy} onClick={async () => {
          setBusy(true); setError(''); setNotice('');
          try { const result = await request<{ delivery: string }>(`/organizations/${org.id}/admin-invitation`, {}); setData(await loadDirectory()); setNotice(result.delivery === 'sent' ? 'Admin invitation sent.' : 'Email delivery failed. Check email configuration and try again.'); }
          catch (reason) { setError((reason as Error).message); } finally { setBusy(false); }
        }}>{busy ? 'Sending…' : 'Resend admin invitation'}</button>}
      </article>)}</div>
      {!data.organizations.length && <p>No organizations yet. Create one to get started.</p>}
    </section>}
    {view === 'overview' && data && <><div className="academy-admin-stats"><a href="/admin/platform/organizations"><Building2 size={22}/><strong>{data.organizations.length}</strong>Organizations</a><a href="/admin/platform/users"><GraduationCap size={22}/><strong>{data.users.filter(member => member.role.endsWith('_learner')).length}</strong>Learners</a><a href="/admin/platform/users"><Users size={22}/><strong>{data.users.filter(member => member.role.endsWith('_creator')).length}</strong>Teachers</a></div><h2>People &amp; permissions</h2></>}
    {data && !['create', 'organizations', 'detail', 'edit'].includes(view) && <>
      {view === 'learners' && <div className="academy-admin-filters" role="group" aria-label="Filter people">{[['all', 'All learners & teachers'], ['learners', 'Learners'], ['individual_creator', 'Individual teachers'], ['organization_creator', 'Organization teachers']].map(([value, label]) => <button key={value} aria-pressed={filter === value} onClick={() => { setFilter(value); setTarget(undefined); }}>{label}</button>)}</div>}
      <label className="academy-access-search">Find a person<input type="search" placeholder="Search by name or email" value={query} onChange={event => setQuery(event.target.value)} /></label>
      <p className="academy-access-help">People appear after their first Academy sign-in. {data.truncated && 'Showing the first 200 accounts.'}</p>
      <div className="academy-access-table"><table><caption className="sr-only">Academy accounts and their roles</caption><thead><tr><th>Person</th><th>Role</th><th>Organization</th><th>Status</th>{data.canManage && <th>Access</th>}</tr></thead>
        <tbody>{people.map(member => <tr key={member.uid}>
          <td><strong>{member.displayName || 'Academy member'}</strong><span>{member.email}</span></td><td>{roleLabel(member.role)}</td>
          <td>{data.organizations.find(org => org.id === member.orgId)?.name || '—'}</td><td>{member.status}</td>
          {data.canManage && <td><button disabled={busy || member.uid === user?.uid} onClick={() => { setTarget(member); setRole(member.role); setOrgId(member.orgId); setStatus(member.status); setError(''); }}>Edit access{member.uid === user?.uid ? ' (you)' : ''}</button></td>}
        </tr>)}</tbody></table></div>
      {!people.length && <p>No people match your search or selected filter.</p>}
    </>}
    {target && <section className="academy-access-editor" aria-labelledby="edit-access-title">
      <h2 id="edit-access-title">Edit access for {target.displayName || target.email}</h2>
      <form onSubmit={event => { event.preventDefault(); void save(); }}>
        <label>Role<select value={role} disabled={busy} onChange={event => setRole(event.target.value as AccountRole)}>{roles.map(value => <option key={value} value={value}>{roleLabel(value)}</option>)}</select></label>
        {role.startsWith('organization_') && <label>Organization<select required value={orgId} disabled={busy || !platform} onChange={event => setOrgId(event.target.value)}><option value="">Choose organization</option>{data?.organizations.map(org => <option key={org.id} value={org.id}>{org.name}</option>)}</select></label>}
        <label>Access status<select disabled={busy} value={status} onChange={event => setStatus(event.target.value)}><option value="active">Active</option><option value="suspended">Suspended</option></select></label>
        <div><button className="academy-button" disabled={busy}>{busy ? 'Saving…' : 'Save access'}</button><button type="button" disabled={busy} onClick={() => setTarget(undefined)}>Cancel</button></div>
      </form>
    </section>}
    </div>
  </main>;
}
