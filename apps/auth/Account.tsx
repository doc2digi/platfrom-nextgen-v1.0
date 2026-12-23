import { useEffect, useState } from 'react';
import { getAuth, GoogleAuthProvider, inMemoryPersistence, setPersistence, signInWithPopup, signOut } from 'firebase/auth';
import { firebaseApp } from '@cogverse/firebase';
import { brokerRequest } from '@cogverse/auth-client';
import { products, isProduct } from '@cogverse/types';

type Profile = { uid: string; email: string; displayName: string; photoURL: string; phoneNumber: string };
type Contact = { name: string; email: string; address: string; country: string; taxId: string };
type ProductBilling = { product: 'academy' | 'vlearn'; unavailable?: boolean; billingUrl?: string; accounts?: {key: string; kind: string; planId: string; credits: number; status: string}[] };
export function Account() {
  const requestedProduct = new URLSearchParams(location.search).get('product');
  const [profile, setProfile] = useState<Profile>();
  const [contact, setContact] = useState<Contact>();
  const [billing, setBilling] = useState<ProductBilling[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  async function load() {
    const common = await brokerRequest({ action: 'profile' });
    setProfile(common.profile);
    const overview = await brokerRequest({ action: 'billing' });
    setContact(overview.contact); setBilling(overview.products);
  }
  useEffect(() => { void load().catch(reason => { if (reason.status !== 401) setError(reason.message); }).finally(() => setLoading(false)); }, []);
  async function login() {
    setBusy(true); setError('');
    const auth = getAuth(firebaseApp);
    try {
      await setPersistence(auth, inMemoryPersistence);
      const provider = new GoogleAuthProvider(); provider.setCustomParameters({ prompt: 'select_account' });
      const result = await signInWithPopup(auth, provider);
      try { await brokerRequest({ action: 'session', idToken: await result.user.getIdToken() }); } finally { await signOut(auth); }
      await load();
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }
  async function save(action: string, values: object) {
    setBusy(true); setError(''); setNotice('');
    try { await brokerRequest({ action, ...values }); setNotice('Account settings saved.'); }
    catch (reason) { setError((reason as Error).message); } finally { setBusy(false); }
  }
  return <div className="auth-page"><header><a className="auth-brand" href="https://cogverseai.com">CogverseAI</a></header><main className="auth-card account-card">
    <p className="auth-eyebrow">YOUR COGVERSEAI ACCOUNT</p><h1>Account &amp; settings</h1>
    {loading ? <p role="status">Loading your account…</p> : !profile ? <><p>Use the same identity across Academy and VLearn. Each product keeps its own membership and subscription.</p><button disabled={busy} onClick={() => void login()}>{busy ? 'Connecting…' : 'Continue with Google'}</button></> : <>
      <p>Signed in as {profile.email}</p>
      <form onSubmit={event => { event.preventDefault(); void save('update-profile', { profile: { displayName: profile.displayName, photoURL: profile.photoURL, phoneNumber: profile.phoneNumber } }); }}>
        <h2>Shared profile</h2><p>Your name, avatar and phone apply across products. Sign-in email is managed by your identity provider.</p>
        <label>Name<input required maxLength={120} value={profile.displayName} onChange={event => setProfile({ ...profile, displayName: event.target.value })}/></label>
        <label>Avatar URL<input type="url" value={profile.photoURL} onChange={event => setProfile({ ...profile, photoURL: event.target.value })}/></label>
        <label>Phone<input type="tel" value={profile.phoneNumber} onChange={event => setProfile({ ...profile, phoneNumber: event.target.value })}/></label><button disabled={busy}>Save profile</button>
      </form>
      {contact && <form onSubmit={event => { event.preventDefault(); void save('billing-contact', { contact }); }}><h2>Personal billing contact</h2><p>Organization billing remains managed by its authorized administrators in each product.</p>{(['name', 'email', 'address', 'country', 'taxId'] as const).map(key => <label key={key}>{({name:'Billing name',email:'Billing email',address:'Address',country:'Country',taxId:'Tax ID'})[key]}<input type={key === 'email' ? 'email' : 'text'} maxLength={500} value={contact[key]} onChange={event => setContact({ ...contact, [key]: event.target.value })}/></label>)}<button disabled={busy}>Save billing contact</button></form>}
      <section><h2>Your products &amp; subscriptions</h2>{billing.length ? billing.map(item => <article className="account-product" key={item.product}><h3>{item.product === 'academy' ? 'Academy' : 'VLearn'}</h3>{item.unavailable ? <p>Billing details are temporarily unavailable.</p> : <>{item.accounts?.map(owner => <p key={owner.key}>{owner.kind === 'organization' ? 'Organization' : 'Personal'} · {owner.planId} · {owner.status} · {owner.credits} credits</p>)}<a href={item.billingUrl}>Manage this product’s billing</a></>}</article>) : <p>No product memberships yet. Opening these settings does not enroll you in another product.</p>}</section>
      <section><h2>Security</h2><p>Signing out inside a product affects that product. Use this control to sign out across CogverseAI.</p><button disabled={busy} onClick={async () => { setBusy(true); setError(''); try { await brokerRequest({ action: 'logout' }); setProfile(undefined); setContact(undefined); setBilling([]); } catch (reason) { setError((reason as Error).message); } finally { setBusy(false); } }}>Sign out of all products</button></section>
    </>}
    {notice && <p role="status">{notice}</p>}{error && <p role="alert" className="auth-error">{error}</p>}
    <nav className="auth-products">{(isProduct(requestedProduct) ? [requestedProduct] : billing.filter(item => !item.unavailable).map(item => item.product)).map(product => <a key={product} href={products[product]}>Return to {product === 'academy' ? 'Academy' : 'VLearn'}</a>)}</nav>
  </main></div>;
}
