import {PublishPageCapsule} from '../capsules/PublishPageCapsule';
import { useEffect, useState } from 'react';
import { auth } from '../../../../packages/infrastructure/src/client/firebase';
import { StudentPage } from '../../../../packages/runtimes/learning/src/blockRegistry';
import type { CourseNode } from '../../../../packages/domain/src/course/courseModel';
import type { LearnerModuleContext } from '../../../../packages/runtimes/learning/src/learnerModuleContext';

export type PageAddress = { courseId: string; pageId: string; authorId?: string };
export function studioPageLink({ courseId, pageId, authorId }: PageAddress) {
  const url = new URL('/app/studio', location.origin);
  url.searchParams.set('course', courseId);
  url.searchParams.set('page', pageId);
  if (authorId) url.searchParams.set('author', authorId);
  return url.href;
}

export function replaceStudioEditorUrl(address?: { courseId: string; pageId?: string; nodeId?: string }) {
  const url = new URL(location.href);
  if (url.pathname !== '/app/studio') return;
  const { searchParams } = url;
  for (const key of ['course', 'page', 'node', 'author']) searchParams.delete(key);
  if (address) {
    searchParams.set('course', address.courseId);
    if (address.pageId) searchParams.set('page', address.pageId);
    if (address.nodeId) searchParams.set('node', address.nodeId);
  }
  if (url.href !== location.href) history.replaceState(history.state, '', url);
}
async function request<T>(address: PageAddress, settings?: { action: 'grant' | 'revoke'; email: string }, view = false): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to open this page.');
  const query = new URLSearchParams({ courseId: address.courseId, pageId: address.pageId });
  if (address.authorId) query.set('authorId', address.authorId);
  if (view) query.set('view', '1');
  const response = await fetch('/api/studio/page-share?' + query, {
    headers: { Authorization: 'Bearer ' + await user.getIdToken(), 'Content-Type': 'application/json' },
    ...(settings && { method: 'POST', body: JSON.stringify({ ...address, ...settings }) }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Page sharing is unavailable.');
  return data;
}
export function PageShare({ address, dirty }: { address: PageAddress; dirty: boolean }) {
  const [viewers, setViewers] = useState<string[]>([]);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(true);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const refresh = async () => setViewers((await request<{ viewers: string[] }>(address)).viewers);
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try { await action(); }
    catch (failure) { setError((failure as Error).message); }
    finally { setBusy(false); }
  }
  useEffect(() => { void run(refresh); }, []);
  const link = studioPageLink(address);
  return <section className="cv-page-share studio-form" aria-label="Share page">
    <h2>Share page</h2>
    <p>Invited viewers can read the saved lesson after signing in with their email.</p>
    {dirty && <p>Save edits to include them in the shared view.</p>}
    {error && <p role="alert">{error}</p>}
    <form onSubmit={event => {
      event.preventDefault();
      void run(async () => { await request(address, { action: 'grant', email }); setEmail(''); await refresh(); });
    }}>
      <label>Viewer email<input type="email" maxLength={254} required value={email} onChange={event => setEmail(event.target.value)}/></label>
      <button type="submit" disabled={busy}>Grant view access</button>
    </form>
    {viewers.length > 0 && <ul>{viewers.map(viewer => <li key={viewer}>{viewer} <button type="button" disabled={busy}
      onClick={() => void run(async () => { await request(address, { action: 'revoke', email: viewer }); await refresh(); })}>Remove</button></li>)}</ul>}
    <label>Viewer link<input readOnly value={link} onFocus={event => event.target.select()}/></label>
    <button type="button" onClick={() => {
      if (!navigator.clipboard) { setStatus('Select and copy the link above.'); return; }
      void navigator.clipboard.writeText(link).then(() => setStatus('Link copied.')).catch(() => setStatus('Select and copy the link above.'));
    }}>Copy viewer link</button>
    {status && <span role="status">{status}</span>}
    <PublishPageCapsule courseId={address.courseId} pageId={address.pageId} dirty={dirty}/>
  </section>;
}
export function SharedStudioPage({ address }: { address: PageAddress }) {
  const [lesson, setLesson] = useState<{ page: CourseNode; moduleContext?: LearnerModuleContext }>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    void request<{ page: CourseNode; moduleContext?: LearnerModuleContext }>(address, undefined, true)
      .then(result => { if (active) setLesson(result); }).catch(failure => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [address.authorId, address.courseId, address.pageId]);
  return <main className="studio-shell cv-shared-page"><a href="/app/studio">Academy Studio</a>
    {lesson ? <StudentPage key={lesson.page.id} page={lesson.page} moduleContext={lesson.moduleContext} navigation={{ pageHref: pageId => studioPageLink({ ...address, pageId }),
      ...(address.authorId && { assessment: { ...address, authorId: address.authorId } }) }}/> : error ? <p role="alert">{error}</p> : <p role="status">Opening shared page…</p>}
  </main>;
}
