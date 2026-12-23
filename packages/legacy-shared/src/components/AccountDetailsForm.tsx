import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../app/providers/AuthProvider';
import { auth } from '../../../infrastructure/src/client/firebase';
import { ChevronDown } from 'lucide-react';

export function AccountDetailsForm({ requireFullName = false, compact = false }: { requireFullName?: boolean; compact?: boolean }) {
  const { userProfile, refreshAccountProfile } = useAuth();
  const [displayName, setDisplayName] = useState(userProfile?.displayName || '');
  const [fullName, setFullName] = useState(userProfile?.fullName || '');
  const [phoneNumber, setPhone] = useState(userProfile?.phoneNumber || '');
  const previousCommon = useRef({ displayName: userProfile?.displayName || '', phoneNumber: userProfile?.phoneNumber || '' });
  useEffect(() => {
    const previous = previousCommon.current;
    setDisplayName(current => current === previous.displayName ? userProfile?.displayName || '' : current);
    setPhone(current => current === previous.phoneNumber ? userProfile?.phoneNumber || '' : current);
    previousCommon.current = { displayName: userProfile?.displayName || '', phoneNumber: userProfile?.phoneNumber || '' };
  }, [userProfile?.displayName, userProfile?.phoneNumber]);
  const [confirmed, setConfirmed] = useState(Boolean(userProfile?.fullNameConfirmed));
  const [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const certificateDetails = useRef<HTMLDetailsElement>(null);
  const certificateNameInput = useRef<HTMLInputElement>(null);
  const changed = displayName !== (userProfile?.displayName || '') || fullName !== (userProfile?.fullName || '') || phoneNumber !== (userProfile?.phoneNumber || '') || confirmed !== Boolean(userProfile?.fullNameConfirmed);
  const certificateFields = <div className="space-y-3">
    <label className="block text-sm font-semibold">Full name {requireFullName ? '(required)' : '(for certificates)'}<input ref={certificateNameInput} disabled={busy} required={requireFullName} maxLength={120} autoComplete="name" value={fullName} onChange={event => { setFullName(event.target.value); setConfirmed(false); setMessage(''); }} className="mt-1 block min-h-11 w-full rounded-xl border border-slate-300 px-3 !text-base focus-visible:outline-2 focus-visible:outline-orange-500" /></label>
    <label className="flex items-start gap-2 text-sm"><input disabled={busy} type="checkbox" required={requireFullName} checked={confirmed} onChange={event => { setConfirmed(event.target.checked); setMessage(''); }} className="mt-1" />I confirm this is my full name as it should appear on certificates.</label>
  </div>;
  return <form aria-label="Account details" className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 text-slate-800 sm:p-5" onSubmit={async event => {
    event.preventDefault(); setBusy(true); setMessage(''); setFailed(false);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error('Sign in to save your profile.');
      const response = await fetch('/api/account/details', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ displayName, fullName, fullNameConfirmed: confirmed, phoneNumber }) });
      const data = await response.json(); if (!response.ok) {
        if (data.field === 'fullName' && certificateDetails.current) certificateDetails.current.open = true;
        throw new Error(data.message || 'Unable to save profile.');
      }
      await refreshAccountProfile(false); setMessage('Profile saved.');
    } catch (error) { setFailed(true); setMessage(error instanceof Error ? error.message : 'Unable to save profile.'); }
    finally { setBusy(false); }
  }}>
    <div><h2 className="text-base font-bold">{requireFullName ? 'Confirm your certificate name' : compact ? 'Personal details' : 'Your account details'}</h2><p className="mt-1 text-xs leading-5 text-slate-500">{requireFullName ? 'Your full name will appear on your certificate. Your email address will not be used as your name.' : 'Update the name shown on your account and your contact details.'}</p></div>
    <div className={compact ? 'grid gap-4 sm:grid-cols-2' : 'space-y-4'}>
      <label className="block text-sm font-semibold">Display name<input disabled={busy} required maxLength={120} autoComplete="nickname" value={displayName} onChange={event => { setDisplayName(event.target.value); setMessage(''); }} className="mt-1 block min-h-11 w-full rounded-xl border border-slate-300 px-3 !text-base focus-visible:outline-2 focus-visible:outline-orange-500" /></label>
      <label className="block text-sm font-semibold">Phone number <span className="font-normal text-slate-500">(optional)</span><input disabled={busy} type="tel" maxLength={25} autoComplete="tel" value={phoneNumber} onChange={event => { setPhone(event.target.value); setMessage(''); }} className="mt-1 block min-h-11 w-full rounded-xl border border-slate-300 px-3 !text-base focus-visible:outline-2 focus-visible:outline-orange-500" /></label>
    </div>
    {compact && !requireFullName ? <details ref={certificateDetails} className="group rounded-xl border border-slate-200 px-3 py-2">
      <summary className="flex min-h-8 cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold [&::-webkit-details-marker]:hidden"><span>Certificate name <span className="ml-1 text-xs font-normal text-slate-500">{fullName && confirmed ? 'Confirmed' : 'Optional'}</span></span><ChevronDown size={16} className="shrink-0 transition-transform group-open:rotate-180" /></summary>
      <div className="pb-2 pt-3">{certificateFields}</div>
    </details> : certificateFields}
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
      <p className="text-xs text-slate-500">{compact && changed ? 'You have unsaved changes.' : 'Your email is managed by your sign-in provider.'}</p>
      <button disabled={busy || compact && !changed} className="min-h-11 w-full rounded-xl bg-[#17372f] px-4 text-sm font-bold text-white hover:bg-[#245448] disabled:opacity-50 sm:w-auto">{busy ? 'Saving…' : 'Save profile'}</button>
    </div>
    {message && <p role={failed ? 'alert' : 'status'} className={`rounded-lg p-3 text-sm ${failed ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-800'}`}>{message}</p>}
  </form>;
}
