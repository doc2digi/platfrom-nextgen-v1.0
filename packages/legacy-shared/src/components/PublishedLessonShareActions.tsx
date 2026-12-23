import { useEffect, useRef, useState } from 'react';
import { Share2 } from 'lucide-react';
import { AssignLessonPanel } from './AssignLessonPanel';
import { inviteLessonRecipients, updateLessonSharing } from '../../../infrastructure/src/client/lessonSharingService';

type Mode = 'link' | 'invite' | 'assign';
const modes: Array<{ id: Mode; label: string }> = [{ id: 'link', label: 'Share link' }, { id: 'invite', label: 'Invite by email' }, { id: 'assign', label: 'Assign lesson' }];
const button = 'min-h-10 rounded-xl border border-[#d6ddd6] px-3 py-2 text-sm font-bold hover:bg-[#f4faf7] disabled:opacity-50';

export function PublishedLessonShareActions({ deploymentId, title, visibility, onSharingChanged, compact = false }: { deploymentId: string; title: string; visibility: string; onSharingChanged?: (visibility: string) => void; compact?: boolean }) {
  const [mode, setMode] = useState<Mode | null>(null);
  return <>
    {compact ? <button type="button" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#17372f] px-4 text-xs font-bold text-white hover:bg-[#245448] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500" onClick={() => setMode('link')}><Share2 size={15} />Share</button> : modes.map(item => <button key={item.id} type="button" className={button} onClick={() => setMode(item.id)}>{item.label}</button>)}
    {mode && <SharingDialog key={deploymentId} deploymentId={deploymentId} title={title} visibility={visibility} initialMode={mode} onClose={() => setMode(null)} onSharingChanged={onSharingChanged} />}
  </>;
}

function SharingDialog({ deploymentId, title, visibility, initialMode, onClose, onSharingChanged }: { deploymentId: string; title: string; visibility: string; initialMode: Mode; onClose: () => void; onSharingChanged?: (visibility: string) => void }) {
  const [mode, setMode] = useState(initialMode);
  const [currentVisibility, setVisibility] = useState(visibility);
  const [emails, setEmails] = useState('');
  const [days, setDays] = useState(7);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [deliveries, setDeliveries] = useState<Array<{ email: string; status: string }>>([]);
  const dialog = useRef<HTMLElement>(null);
  const link = `${window.location.origin}/embed/${encodeURIComponent(deploymentId)}`;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    return () => previous?.focus();
  }, []);
  const changeAccess = async (next: 'free_platform' | 'invite_only') => {
    setBusy(true); setError(''); setMessage('');
    try { const result = await updateLessonSharing(deploymentId, next); setVisibility(result.visibility); onSharingChanged?.(result.visibility); setMessage(next === 'free_platform' ? 'Public link enabled for this published version.' : 'Public access disabled. Invitations and assignments remain available.'); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to update access.'); }
    finally { setBusy(false); }
  };
  const sendInvites = async () => {
    const recipients = [...new Set(emails.split(/[\s,;]+/).map(email => email.trim().toLowerCase()).filter(Boolean))];
    if (!recipients.length || recipients.length > 50 || recipients.some(email => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) { setError('Enter between 1 and 50 valid email addresses.'); return; }
    setBusy(true); setError(''); setMessage(''); setDeliveries([]);
    try {
      const result = await inviteLessonRecipients(deploymentId, recipients, days);
      setDeliveries(result.results);
      const failed = result.results.filter(item => item.status !== 'sent');
      setEmails(failed.map(item => item.email).join('\n'));
      setMessage(`${result.results.length - failed.length} invitation(s) sent.${failed.length ? ` ${failed.length} failed; retry the remaining addresses.` : ''}`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Unable to send invitations.'); }
    finally { setBusy(false); }
  };
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-5">
    <section ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label={`${mode === 'assign' ? 'Assign' : 'Share'} ${title}`} className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 text-[#17231f] shadow-xl outline-none" onKeyDown={event => {
      if (event.key === 'Escape' && !busy) onClose();
      if (event.key === 'Tab') {
        const nodes = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), a[href]') || []);
        const first = nodes[0], last = nodes.at(-1);
        if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    }}>
      <header className="flex items-start justify-between gap-3"><div><h2 className="text-lg font-bold">{title}</h2><p className="mt-1 text-xs text-[#69746e]">Share this published version. No republishing needed.</p></div><button type="button" disabled={busy} onClick={onClose} className={button}>Close</button></header>
      <nav aria-label="Sharing options" className="my-4 flex flex-wrap gap-2">{modes.map(item => <button key={item.id} type="button" disabled={busy} aria-pressed={mode === item.id} onClick={() => { setMode(item.id); setError(''); setMessage(''); }} className={`${button} ${mode === item.id ? 'border-emerald-700 bg-emerald-50 text-emerald-800' : ''}`}>{item.id === 'assign' ? 'Assign to users' : item.label}</button>)}</nav>
      {mode === 'link' && <section className="space-y-3 rounded-xl border bg-[#f4faf7] p-4"><h3 className="font-bold">Public lesson link</h3>{currentVisibility === 'free_platform' ? <>
        <p className="text-sm text-[#69746e]">Anyone with this link can open the lesson. It also appears in the public learner catalog.</p>
        <label className="block text-xs font-bold">Lesson URL<input aria-label="Lesson URL" readOnly value={link} onFocus={event => event.target.select()} className="mt-1 w-full rounded-lg border border-slate-400 bg-white p-3 text-sm" /></label>
        <button type="button" className={button} onClick={async () => { try { await navigator.clipboard.writeText(link); setError(''); setMessage('Link copied.'); } catch { setError('Select the lesson URL and copy it manually.'); } }}>Copy link</button>
        <button type="button" disabled={busy} className={`${button} ml-2`} onClick={() => void changeAccess('invite_only')}>Turn off public access</button>
        <p className="text-xs text-[#69746e]">Turning off public access restricts this version to invited and assigned learners.</p>
      </> : <><p className="text-sm text-[#69746e]">This lesson is currently restricted. Enabling a public link lets anyone open it and adds it to the public learner catalog. Existing invitations and assignments stay valid.</p><button type="button" disabled={busy} className={`${button} bg-emerald-700 text-white hover:bg-emerald-800`} onClick={() => void changeAccess('free_platform')}>{busy ? 'Enabling...' : 'Enable public link'}</button></>}</section>}
      {mode === 'invite' && <form onSubmit={event => { event.preventDefault(); void sendInvites(); }} className="space-y-3 rounded-xl border p-4"><h3 className="font-bold">Invite learners by email</h3><p className="text-xs text-[#69746e]">Invite any email address. Each recipient receives a personal access link and verifies their email.</p><label className="block text-xs font-bold">Email addresses<textarea aria-label="Email addresses" required disabled={busy} value={emails} onChange={event => setEmails(event.target.value)} rows={4} placeholder="learner@example.com" className="mt-1 w-full rounded-lg border border-slate-400 p-3 text-sm" /><span className="font-normal text-[#69746e]">Separate addresses with commas or new lines. Up to 50 per batch.</span></label><label className="block text-xs font-bold">Invitation expires in (days)<input aria-label="Invitation expiry days" type="number" min={1} max={90} required disabled={busy} value={days} onChange={event => setDays(Number(event.target.value))} className="ml-2 w-20 rounded-lg border p-2" /></label><button type="submit" disabled={busy || !emails.trim()} className={`${button} bg-emerald-700 text-white hover:bg-emerald-800`}>{busy ? 'Sending...' : 'Send invitations'}</button>{deliveries.length > 0 && <ul className="space-y-1 text-xs">{deliveries.map(item => <li key={item.email} className={item.status === 'sent' ? 'text-emerald-800' : 'text-rose-700'}>{item.email} — {item.status === 'sent' ? 'Sent' : 'Delivery failed'}</li>)}</ul>}</form>}
      {mode === 'assign' && <AssignLessonPanel deploymentId={deploymentId} />}
      {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}{message && <p role="status" className="mt-3 text-sm text-emerald-800">{message}</p>}
    </section>
  </div>;
}
