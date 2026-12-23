import { useState } from 'react';
import { useAuth } from '../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { useRouter } from '../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { OrganizationCreate } from './OrganizationCreate';

export function OrganizationOnboarding() {
  const { user, refreshAccountProfile } = useAuth();
  const { navigate } = useRouter();
  const [created, setCreated] = useState(false);
  const [error, setError] = useState('');
  const [opening, setOpening] = useState(false);
  async function open() {
    setOpening(true); setError('');
    try { await refreshAccountProfile(); navigate('/app/org/admin', { replace: true }); }
    catch (reason) { setError((reason as Error).message); }
    finally { setOpening(false); }
  }
  return <main className="academy-access-page"><header><p className="academy-eyebrow">YOUR ACADEMY ORGANIZATION</p><h1>Create your organization</h1><p>You will become its Organization Admin and can manage its people and permissions.</p></header>
    {created ? <section className="academy-organization-create"><h2>Your organization is ready.</h2><p>Your administrator access has been created.</p><button disabled={opening} className="academy-button" onClick={() => void open()}>{opening ? 'Opening organization…' : 'Open organization'}</button>{error && <p role="alert">{error}</p>}</section> :
      <OrganizationCreate self contact={{ name: user?.displayName || '', email: user?.email || '' }} create={async details => {
        const response = await fetch('/api/academy-organizations', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user!.getIdToken()}` }, body: JSON.stringify(details) });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'Unable to create your organization.');
        setCreated(true);
      }} done={() => void open()} />}
  </main>;
}
