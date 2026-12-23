import { useState } from 'react';
import { getWorkspaceInvitationFailures, retryWorkspaceInvitation } from '../../../../../../packages/infrastructure/src/client/workspaceInvitationRecovery';

export function WorkspaceInvitationRecovery({ orgId, onRecovered }: { orgId?: string; onRecovered?: () => void }) {
  const [failures, setFailures] = useState(() => getWorkspaceInvitationFailures(orgId));
  const [retrying, setRetrying] = useState<string | null>(null);

  if (!failures.length) return null;

  return (
    <section aria-label="Teammate invitations needing attention" className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
      <h2 className="font-bold text-amber-950">Your workspace is ready. Some teammate invitations need attention.</h2>
      <p className="mt-1 text-sm text-amber-900">You can use the workspace while you retry these invitations.</p>
      <ul className="mt-3 space-y-3">
        {failures.map(item => {
          const key = `${item.orgId}:${item.email}`;
          return (
            <li key={key} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-3">
              <div>
                <p className="text-sm font-semibold">{item.email}{!orgId && ` · ${item.organizationName}`}</p>
                <p role="status" className="text-sm text-amber-900">{item.error}</p>
              </div>
              <button type="button" disabled={retrying !== null} aria-label={`Retry invitation for ${item.email}`} className="rounded-lg bg-[#17231f] px-3 py-2 text-sm font-bold text-white disabled:opacity-50"
                onClick={async () => {
                  setRetrying(key);
                  try {
                    const recovered = await retryWorkspaceInvitation(item);
                    setFailures(getWorkspaceInvitationFailures(orgId));
                    if (recovered) onRecovered?.();
                  } finally { setRetrying(null); }
                }}>
                {retrying === key ? 'Retrying…' : 'Retry invitation'}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
