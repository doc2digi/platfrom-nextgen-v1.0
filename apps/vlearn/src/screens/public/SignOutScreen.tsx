import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';

export function SignOutScreen() {
  const { signOut } = useAuth();
  const { navigate } = useRouter();
  const operation = useRef<Promise<void> | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    operation.current ??= signOut();
    void operation.current.then(() => {
      if (active) navigate('/');
    }, () => {
      if (active) setError(true);
    });
    return () => { active = false; };
  }, [navigate, signOut, attempt]);

  return <main className="flex min-h-screen items-center justify-center bg-[#f6f3ee] p-6 text-[#17231f]">
    {error ? <div><p role="alert">Central sign-out could not finish. Check your connection and retry.</p>
      <button onClick={() => { operation.current = null; setError(false); setAttempt(n => n+1); }}>Retry sign-out</button></div> :
      <div className="flex items-center gap-2 text-sm font-bold" role="status"><Loader2 size={18} className="animate-spin"/> Signing you out…</div>}
  </main>;
}
