import { useState, type FormEvent, type ReactNode } from 'react';
import { useAuth } from '../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { codingAudiences, codingJourneyModes, defaultCodingPreferences, readCodingPreferences, type CodingPreferences } from '../../../../packages/domain/src/coding/preferences';
import { isLearnerRole } from '../../../../packages/domain/src/auth/accountAccess';

export function CodingPreferencesForm({ initial, onSave, action }: {
  initial: CodingPreferences; onSave: (preferences: CodingPreferences) => Promise<void>; action: string;
}) {
  const [value, setValue] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const update = (next: Partial<CodingPreferences>) => { setValue(current => ({ ...current, ...next })); setSaved(false); };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true); setError(''); setSaved(false);
    try { await onSave(value); setSaved(true); }
    catch (reason) { setError((reason as Error).message); }
    finally { setSaving(false); }
  };
  const selectClass = 'mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2 text-slate-900';
  return <form className="space-y-3" onSubmit={submit}>
    <div className="grid gap-2 text-sm font-semibold sm:grid-cols-2">
      <label>I�m using this as a<select className={selectClass} value={value.audience} onChange={e => update({ audience: e.target.value as CodingPreferences['audience'] })}>{codingAudiences.map(item => <option key={item} value={item}>{item==='Student' ? 'Learner (any age)' : item}</option>)}</select></label>
      <label>Python experience<select className={selectClass} value={value.level} onChange={e => update({level:e.target.value as CodingPreferences['level']})}><option value="Beginner">I'm new to programming</option><option value="Intermediate">I know some Python basics</option><option value="Advanced">I can write small programs</option></select></label>
      <label>Learning approach<select className={selectClass} value={value.mode} onChange={e => update({mode:e.target.value as CodingPreferences['mode']})}>{codingJourneyModes.map(mode => <option key={mode} value={mode}>{mode==='guided' ? 'Guided journey' : 'Explore freely'}</option>)}</select></label>
      <label>Language<select className={selectClass} value={value.language} onChange={e => update({ language: e.target.value as CodingPreferences['language'] })}><option value="en">English</option><option value="bn">&#2476;&#2494;&#2434;&#2482;&#2494; (Bengali)</option></select></label>
    </div>
    <button type="submit" disabled={saving} className="min-h-11 rounded-lg bg-emerald-800 px-4 font-semibold text-white disabled:opacity-60">{saving ? 'Saving�' : action}</button>
    {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
    {saved && <p role="status" className="text-sm text-emerald-800">Coding preferences saved.</p>}
  </form>;
}

function useCodingPreferences() {
  const { user, userProfile, accountAccess, refreshAccountProfile } = useAuth();
  const [saved, setSaved] = useState<{ uid: string; value: CodingPreferences }>();
  const uid = user?.uid;
  const editableDefaults: CodingPreferences = {
    ...defaultCodingPreferences,
    audience: isLearnerRole(accountAccess.role) ? 'Student' : 'Teacher',
  };
  const preferences = saved && saved.uid === uid ? saved.value : readCodingPreferences(userProfile?.codingPreferences);
  async function save(value: CodingPreferences) {
    if (!user) throw new Error('Sign in to save coding preferences.');
    const token = await user.getIdToken();
    const response = await fetch('/api/account/coding-preferences', {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(value),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || 'Unable to save coding preferences.');
    setSaved({ uid: user.uid, value });
    void refreshAccountProfile?.(false).catch(() => undefined);
  }
  return { uid, preferences, editableDefaults, save, setupChanged: Boolean(userProfile?.codingPreferences && !readCodingPreferences(userProfile.codingPreferences)) };
}

export function CodingPreferencesGate({ children }: { children: (preferences: CodingPreferences) => ReactNode }) {
  const { uid, preferences, editableDefaults, save, setupChanged } = useCodingPreferences();
  const [skippedUid,setSkippedUid] = useState<string>();
  if (!uid) return children(defaultCodingPreferences);
  if (preferences) return children(preferences);
  if (skippedUid === uid) return children({...editableDefaults,mode:'explore'});
  return <section className="mx-auto max-w-xl space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-slate-900 sm:p-6" aria-labelledby="coding-setup">
    <h1 id="coding-setup" className="text-xl font-bold">Set up your coding workspace</h1>
    <p className="text-sm text-slate-600">Choose your coding experience and preferences. You can change them from your profile.</p>
    {setupChanged && <p role="status" className="text-sm text-amber-800">Your saved coding preferences need an update. Choose new preferences or skip setup to explore.</p>}
    <CodingPreferencesForm initial={editableDefaults} onSave={save} action="Save and continue" />
    <button type="button" onClick={() => setSkippedUid(uid)} className="min-h-11 text-sm font-semibold underline">Skip setup and explore</button>
  </section>;
}

export function CodingPreferencesProfile() {
  const { uid, preferences, editableDefaults, save } = useCodingPreferences();
  if (!uid) return null;
  return <section className="mx-auto my-4 max-w-4xl space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-slate-900" aria-labelledby="coding-profile-title">
    <h2 id="coding-profile-title" className="text-lg font-bold">Coding preferences</h2>
    <CodingPreferencesForm key={uid} initial={preferences ?? editableDefaults} onSave={save} action="Save coding preferences" />
  </section>;
}
