import { useEffect, useState } from 'react';
import { useRouter } from '../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { OrganizationCreate } from './OrganizationCreate';
import type { OrganizationDetails } from './organizationDetails';

export function OrganizationDetail({ id, editing, request }: { id: string; editing: boolean; request: <T>(path?: string, body?: object, signal?: AbortSignal) => Promise<T> }) {
  const { navigate } = useRouter();
  const [data, setData] = useState<{ details: OrganizationDetails; invitationStatus: string }>();
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(new URLSearchParams(location.search).get('delete') === '1');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const base = `/organizations/${encodeURIComponent(id)}`;
  const href = `/admin/platform/organizations?organization=${encodeURIComponent(id)}` as const;
  useEffect(() => {
    const controller = new AbortController(); setError('');
    void request<{ details: OrganizationDetails; invitationStatus: string }>(base, undefined, controller.signal).then(setData).catch(reason => { if (!controller.signal.aborted) setError(reason.message); });
    return () => controller.abort();
  }, [id, retry]);
  if (error && !data) return <p role="alert">{error} <button onClick={() => setRetry(value => value + 1)}>Retry</button> <a href="/admin/platform/organizations">Back to organizations</a></p>;
  if (!data) return <p role="status">Loading organization details…</p>;
  return <section>
    <a href="/admin/platform/organizations">← Back to organizations</a>
    {editing ? <OrganizationCreate initial={data.details} editing cancelHref={href} create={details => request(base + '/update', details)} done={() => navigate(`${href}&updated=1`, { replace: true })} /> : <>
      {new URLSearchParams(location.search).get('updated') === '1' && <p role="status" className="academy-admin-success">Organization updated successfully.</p>}
      <article className="academy-organization-create"><h2>{data.details.name}</h2><dl className="academy-organization-info">
        {Object.entries({ 'Organization type': data.details.type, 'Contact name': data.details.adminName, 'Contact email': data.details.adminEmail, Phone: data.details.phoneNumber, Website: data.details.website, Address: data.details.address, City: data.details.city, 'State or region': data.details.state, Country: data.details.country, 'Postal code': data.details.postalCode, Description: data.details.description, 'Invitation status': data.invitationStatus }).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || 'Not provided'}</dd></div>)}
      </dl><div className="academy-organization-actions"><a className="academy-button" href={href + '&edit=1'}>Edit organization</a><button className="academy-delete-action" onClick={() => setDeleting(true)}>Delete organization</button></div></article>
      {deleting && <section className="academy-organization-delete" aria-labelledby="delete-organization-title"><h2 id="delete-organization-title">Delete {data.details.name}?</h2><p>This removes the organization from the active list, blocks its members’ organization access, and invalidates pending invitations. Accounts and existing records are retained for audit.</p>
        <form onSubmit={async event => {
          event.preventDefault(); if (busy || confirmation !== data.details.name) return;
          setBusy(true); setError('');
          try { await request(base + '/delete', { confirmName: confirmation }); navigate('/admin/platform/organizations?deleted=1', { replace: true }); }
          catch (reason) { setError((reason as Error).message); } finally { setBusy(false); }
        }}><label>Type the organization name to confirm<input value={confirmation} disabled={busy} onChange={event => setConfirmation(event.target.value)} autoComplete="off" /></label>
          <div className="academy-organization-actions"><button className="academy-delete-button" disabled={busy || confirmation !== data.details.name}>{busy ? 'Deleting…' : 'Confirm deletion'}</button><button type="button" disabled={busy} onClick={() => { setDeleting(false); setConfirmation(''); setError(''); }}>Cancel</button></div>
          {error && <p role="alert">{error}</p>}
        </form></section>}
    </>}
  </section>;
}
