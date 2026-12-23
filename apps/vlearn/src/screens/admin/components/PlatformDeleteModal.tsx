import { useEffect, useState } from 'react';
import { AlertTriangle, Loader2, Trash2, X } from 'lucide-react';

type PlatformDeleteModalProps = {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  action?: 'delete' | 'revoke';
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void>;
};

export function PlatformDeleteModal({ open, title, description, confirmLabel = 'Delete permanently', action = 'delete', onClose, onConfirm }: PlatformDeleteModalProps) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setReason('');
    setError('');
    setBusy(false);
  }, [open, title]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [busy, onClose, open]);

  if (!open) return null;

  const submit = async () => {
    const normalizedReason = reason.trim();
    if (!normalizedReason) { setError(action === 'revoke' ? 'Enter a reason for revoking this invitation.' : 'Enter a reason for this deletion.'); return; }
    setBusy(true); setError('');
    try { await onConfirm(normalizedReason); onClose(); }
    catch (operationError) { setError(operationError instanceof Error ? operationError.message : 'Unable to delete this resource.'); setBusy(false); }
  };

  return <div className="fixed inset-0 z-[180] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="platform-delete-title" className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl">
      <div className="flex items-start justify-between gap-4 border-b border-[#eee9e2] p-5 sm:p-6"><div className="flex items-start gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-rose-50 text-rose-700"><AlertTriangle size={19} /></span><div><p className="text-[10px] font-black uppercase tracking-[0.14em] text-rose-600">{action === 'revoke' ? 'Invitation access' : 'Permanent action'}</p><h2 id="platform-delete-title" className="mt-1 text-lg font-black text-[#17231f]">{title}</h2></div></div><button type="button" onClick={onClose} disabled={busy} aria-label="Close deletion dialog" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#737c77] hover:bg-[#f5f2ed] disabled:opacity-50"><X size={17} /></button></div>
      <div className="p-5 sm:p-6"><p className="text-sm leading-6 text-[#68736d]">{description}</p><label className="mt-5 block text-xs font-extrabold text-[#3f4b45]">{action === 'revoke' ? 'Reason for revocation' : 'Reason for deletion'}<textarea autoFocus value={reason} onChange={(event) => setReason(event.target.value)} rows={3} maxLength={500} placeholder={action === 'revoke' ? 'Explain why this invitation should be revoked' : 'Explain why this resource should be deleted'} className="mt-2 w-full resize-none rounded-xl border border-[#dedbd4] bg-[#fbfaf7] p-3 text-sm font-medium outline-none transition focus:border-rose-400 focus:ring-2 focus:ring-rose-100" /></label>{error && <p role="alert" className="mt-3 rounded-xl bg-rose-50 p-3 text-xs font-bold text-rose-700">{error}</p>}<div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><button type="button" onClick={onClose} disabled={busy} className="min-h-11 rounded-xl border border-[#dedbd4] px-4 text-xs font-extrabold text-[#58635d] hover:bg-[#f7f5ef] disabled:opacity-50">Cancel</button><button type="button" onClick={() => void submit()} disabled={busy || !reason.trim()} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 text-xs font-extrabold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50">{busy ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}{busy ? (action === 'revoke' ? 'Revoking...' : 'Deleting...') : confirmLabel}</button></div></div>
    </section>
  </div>;
}
