import { useEffect, useState } from 'react';
import { useRouter, type AppRoute } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { useAuth } from '../../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { HumanCheck } from './components/HumanCheck';
import { startPublicGuestLesson } from '../../../../../packages/infrastructure/src/client/publicLessonService';
import { startLibraryLesson } from '../../../../../packages/infrastructure/src/client/learnerLibraryService';
import type { PublishedDeployment } from '../../../../../packages/domain/src/deployment';
export function PublicLessonAccessGate({ deploymentId, onGuest, onMember }: { deploymentId: string; onGuest: (sessionId: string, deployment: PublishedDeployment) => void; onMember: (sessionId: string) => void }) {
  const { navigate } = useRouter(); const { user, isLoading } = useAuth();
  const [details, setDetails] = useState<{ title: string; author: string; duration: number } | null>(null);
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [humanToken, setHumanToken] = useState<string | null>(null); const [checkVersion, setCheckVersion] = useState(0);
  useEffect(() => { let cancelled = false; void fetch(`/api/public-lessons/${encodeURIComponent(deploymentId)}`).then(async response => { const value = await response.json(); if (!response.ok) throw new Error(value.message || 'This lesson is unavailable.'); return value; }).then(value => { if (!cancelled) setDetails(value); }).catch(reason => { if (!cancelled) setError(reason.message); }); return () => { cancelled = true; }; }, [deploymentId]);
  const start = async () => {
    setBusy(true); setError('');
    try { if (user) { const result = await startLibraryLesson(deploymentId); sessionStorage.setItem(`vlearn_active_learner_session_${deploymentId}`, result.sessionId); onMember(result.sessionId); }
      else { const result = await startPublicGuestLesson(deploymentId, humanToken); sessionStorage.setItem(`vlearn_guest_session_${deploymentId}`, result.sessionId); onGuest(result.sessionId, result.deployment); }
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to start.'); setHumanToken(null); setCheckVersion(value => value + 1); }
    finally { setBusy(false); }
  };
  return <main className="flex min-h-screen items-center justify-center bg-[#f4f6f2] p-5 text-[#17231f]"><section className="w-full max-w-lg rounded-3xl border border-[#dbe4dc] bg-white p-7 shadow-xl"><p className="text-sm font-extrabold tracking-widest text-[#277060]">VLEARN / FREE LESSON</p><h1 className="mt-5 text-2xl font-extrabold">{details?.title || 'Your lesson'}</h1>{details && <p className="mt-3 text-sm text-[#52645b]">By {details.author} / {details.duration ? `${Math.max(1, Math.ceil(details.duration / 60))} min` : 'Self-paced'}</p>}<p className="mt-5 text-sm leading-6 text-[#52645b]">{user ? 'Learn with your VLearn account. Your progress is saved to My learning.' : 'Start learning without an account. Guest progress stays in this browser for up to 7 days. Sign in whenever you want to save it to your account.'}</p>{!user && <HumanCheck key={checkVersion} action="free_lesson" onToken={setHumanToken} />}<button disabled={!details || isLoading || busy || (!user && humanToken === null)} onClick={() => void start()} className="mt-5 w-full rounded-xl bg-[#236c59] px-4 py-3 font-bold text-white disabled:opacity-50">{busy ? 'Opening lesson...' : user ? 'Start or continue lesson' : 'Start as guest'}</button>{!user && <button onClick={() => navigate(`/auth/sign-in?returnTo=${encodeURIComponent(`/embed/${deploymentId}`)}` as AppRoute)} className="mt-3 w-full rounded-xl border border-[#b6c9be] px-4 py-3 text-sm font-semibold">Sign in to save your learning</button>}{error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}<p className="mt-5 text-xs leading-5 text-[#64766c]">Guest access has fair-use limits. Sign in for cross-device progress, AI tools where available, and named completion records.</p></section></main>;
}
