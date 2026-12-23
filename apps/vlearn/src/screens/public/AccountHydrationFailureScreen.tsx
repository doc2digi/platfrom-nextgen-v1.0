import { useState } from 'react';
import { useAuth } from '../../../../../packages/legacy-shared/src/app/providers/AuthProvider';

export function AccountHydrationFailureScreen() {
  const { hydrationError, retryAccountHydration, signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setActionError(null);
    try { await action(); } catch { setActionError('Unable to finish. Please try again.'); }
    finally { setBusy(false); }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f6f3ee] p-5">
      <section className="w-full max-w-md rounded-3xl bg-white p-7 text-center shadow-xl">
        <h1 className="text-2xl font-black text-[#17231f]">We couldn't load your account</h1>
        <p role="alert" className="mt-3 text-sm text-[#737d77]">{hydrationError || 'Your account details could not be checked. Please retry.'}</p>
        <button type="button" disabled={busy} onClick={() => void run(retryAccountHydration)} className="mt-6 h-11 w-full rounded-xl bg-[#fc7303] text-sm font-extrabold text-white disabled:opacity-60">
          {busy ? 'Retrying...' : 'Retry loading account'}
        </button>
        <button type="button" disabled={busy} onClick={() => void run(signOut)} className="mt-4 text-sm font-bold text-[#16766a] disabled:opacity-60">Sign out</button>
        {actionError && <p role="status" className="mt-3 text-sm text-red-700">{actionError}</p>}
      </section>
    </main>
  );
}
