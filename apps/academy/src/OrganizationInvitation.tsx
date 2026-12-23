import { useEffect, useState } from 'react';
import { useAuth } from '../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { useRouter } from '../../../packages/legacy-shared/src/app/providers/RouterProvider';

export function OrganizationInvitation({ signIn, busy, error }: { signIn: () => void; busy: boolean; error: string }) {
  const { user, refreshAccountProfile, signOut } = useAuth();
  const { navigate } = useRouter();
  const [invitation] = useState(() => new URLSearchParams(location.hash.slice(1)).get('invite') || '');
  const [details, setDetails] = useState<{ organizationName: string; accepted: boolean }>();
  const [failure, setFailure] = useState('');
  const [joining, setJoining] = useState(false);
  const [retry, setRetry] = useState(0);
  async function request(action: string, signal?: AbortSignal) {
    const response = await fetch('/api/academy-invitations/' + action, { method: 'POST', signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user!.getIdToken()}` }, body: JSON.stringify({ invitation }) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || 'This invitation cannot be opened.');
    return result;
  }
  useEffect(() => {
    setDetails(undefined); setFailure('');
    if (!user || !invitation) return;
    const controller = new AbortController();
    void request('inspect', controller.signal).then(setDetails).catch(reason => { if (!controller.signal.aborted) setFailure(reason.message); });
    return () => controller.abort();
  }, [user?.uid, invitation, retry]);
  async function join() {
    if (joining) return;
    setJoining(true); setFailure('');
    try { await request('accept'); await refreshAccountProfile(); navigate('/app/org/admin', { replace: true }); }
    catch (reason) { setFailure((reason as Error).message); }
    finally { setJoining(false); }
  }
  return <main className="academy-access-page"><section className="academy-organization-create">
    <p className="academy-eyebrow">COGVERSEAI ACADEMY</p><h1>Join your organization</h1>
    {!invitation ? <p role="alert">This invitation link is incomplete. Open the full link from your email.</p> : !user ? <>
      <p>You have been invited to join as an Organization Admin. Sign in with the email address that received the invitation, then review and accept it.</p>
      <button className="academy-button" disabled={busy} onClick={signIn}>{busy ? 'Connecting…' : 'Sign in'}</button>
    </> : <>
      <p>Signed in as <strong>{user.email}</strong>.</p>
      {!details && !failure && <p role="status">Checking your invitation…</p>}
      {details && <><h2>{details.organizationName}</h2><p>{details.accepted ? 'You have already joined this organization.' : 'Accept this invitation to manage this organization as an Organization Admin.'}</p><button className="academy-button" disabled={joining} onClick={() => void join()}>{joining ? 'Opening organization…' : details.accepted ? 'Open organization' : 'Accept invitation & join'}</button></>}
      <button className="academy-secondary" disabled={joining} onClick={() => void signOut().catch(reason => setFailure(reason.message))}>Use a different account</button>
    </>}
    {(failure || error) && <p role="alert" className="academy-message">{failure || error}{user && <button onClick={() => setRetry(value => value + 1)}>Retry invitation</button>}</p>}
    <a className="academy-secondary" href="/">Return to Academy</a>
  </section></main>;
}
