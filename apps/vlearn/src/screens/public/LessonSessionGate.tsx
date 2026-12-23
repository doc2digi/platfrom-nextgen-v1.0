import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { auth } from '../../../../../packages/infrastructure/src/client/firebase';
import type { LearnerRuntimeEvidence } from '../../../../../packages/domain/src/publishing';

type LockState = 'loading' | 'active' | 'blocked' | 'failed';
export function LessonSessionGate({ sessionId, children }: { sessionId: string; children: (lease: string, onLost: () => void, evidence: LearnerRuntimeEvidence | null) => ReactNode }) {
  const [state, setState] = useState<LockState>('loading');
  const [lease, setLease] = useState('');
  const [evidence, setEvidence] = useState<LearnerRuntimeEvidence | null>(null);
  const [busy, setBusy] = useState(false);
  const command = useRef<(action: string) => Promise<void>>(async () => {});
  const lose = useCallback(() => setState('blocked'), []);
  useEffect(() => {
    let disposed = false;
    let held = false;
    const owner = crypto.randomUUID();
    const url = `/api/learner-sessions/${encodeURIComponent(sessionId)}/lock`;
    const send = async (action: string) => {
      const token = await auth.currentUser?.getIdToken();
      // StrictMode may dispose its first effect while the token is resolving.
      if (disposed && action !== 'release') throw new Error('Lesson closed');
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 10_000);
      try {
        return await fetch(url, { method: 'POST', signal: controller.signal, keepalive: action === 'release', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ action, lease: owner }) });
      } finally { window.clearTimeout(timeout); }
    };
    const perform = async (action: string) => {
      if (disposed) return;
      setBusy(true);
      try {
        const response = await send(action);
        if (disposed) { if (response.ok) void send('release').catch(() => {}); return; }
        if (!response.ok) { held = false; setState(response.status === 409 ? 'blocked' : 'failed'); return; }
        if (action !== 'heartbeat') { const data = await response.json(); if (disposed) { void send('release').catch(() => {}); return; } setEvidence(data.evidence || null); }
        held = true; setLease(owner); setState('active');
      } catch { if (!disposed) { held = false; setState('failed'); } }
      finally { if (!disposed) setBusy(false); }
    };
    command.current = perform;
    setState('loading');
    void perform('acquire');
    const interval = window.setInterval(() => { if (held) void perform('heartbeat'); }, 20_000);
    const release = () => { if (held) { held = false; void send('release').catch(() => {}); } };
    window.addEventListener('pagehide', release);
    const restore = (event: PageTransitionEvent) => { if (event.persisted) { setState('loading'); void perform('acquire'); } };
    window.addEventListener('pageshow', restore);
    return () => { disposed = true; window.clearInterval(interval); window.removeEventListener('pagehide', release); window.removeEventListener('pageshow', restore); release(); };
  }, [sessionId]);
  if (state === 'active') return <>{children(lease, lose, evidence)}</>;
  return <main className="flex min-h-[70vh] items-center justify-center bg-[#0b0f14] p-6 text-white"><section className="max-w-lg rounded-2xl border border-white/15 p-6">
    {state === 'loading' ? <p role="status">Opening your lesson…</p> : <>
      <h1 className="text-xl font-bold">{state === 'blocked' ? 'This lesson is already open elsewhere' : 'Unable to confirm your active lesson'}</h1>
      <p className="mt-3 text-sm text-white/75">{state === 'blocked' ? 'Continue here to stop the other player and resume your saved progress. Your assessment timer will remain unchanged.' : 'Playback is paused to protect your progress. Check your connection and try again.'}</p>
      <button disabled={busy} onClick={() => void command.current(state === 'blocked' ? 'takeover' : 'acquire')} className="mt-5 rounded-xl bg-emerald-500 px-4 py-3 font-bold text-[#09251d]">{busy ? 'Please wait…' : state === 'blocked' ? 'Continue here' : 'Try again'}</button>
    </>}
  </section></main>;
}
