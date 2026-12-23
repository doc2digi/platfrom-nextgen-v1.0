import { useEffect, useState, type FormEvent } from 'react';
import { GraduationCap } from 'lucide-react';
import type { OrganizationProfile } from '../../../../../../packages/domain/src/organization/types';
import { OrganizationService } from '../../../../../../packages/infrastructure/src/client/organizationService';

const fields = [
  ['clientId', 'Client ID', 'Client ID issued by your LMS'],
  ['deploymentId', 'Deployment ID', 'Deployment ID issued by your LMS'],
  ['issuerUrl', 'LMS issuer URL', 'https://lms.example.edu'],
  ['keysetUrl', 'LMS JWKS URL', 'https://lms.example.edu/.well-known/jwks.json'],
] as const;

export function LmsIntegrationSettings({ organization, onSaved }: {
  organization: OrganizationProfile;
  onSaved: (organization: OrganizationProfile) => void;
}) {
  const [metadata, setMetadata] = useState(() => Object.fromEntries(fields.map(([key]) => [key, organization.ltiConfig?.[key] || ''])) as Record<typeof fields[number][0], string>);
  const [configuration, setConfiguration] = useState<Awaited<ReturnType<typeof OrganizationService.getLtiConfiguration>> | null>(null);
  const [configurationError, setConfigurationError] = useState('');
  useEffect(() => {
    let cancelled = false;
    void OrganizationService.getLtiConfiguration(organization.id).then(value => { if (!cancelled) setConfiguration(value); }).catch(() => { if (!cancelled) setConfigurationError('Unable to check the server connection. Reload to try again.'); });
    return () => { cancelled = true; };
  }, [organization.id]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const dirty = fields.some(([key]) => metadata[key].trim() !== (organization.ltiConfig?.[key] || ''));
  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true); setError(''); setMessage('');
    try {
      const saved = await OrganizationService.updateLmsMetadata(organization.id, metadata);
      setMetadata(Object.fromEntries(fields.map(([key]) => [key, saved.ltiConfig?.[key] || ''])) as typeof metadata);
      onSaved(saved);
      setMessage('LMS metadata saved. Your server registration controls LTI launch and grade sync.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to save LMS settings.');
    } finally { setSaving(false); }
  }
  return <section className="rounded-[2rem] border border-black/8 bg-white p-5 shadow-sm" aria-labelledby="lms-settings-title">
    <div className="mb-4 flex items-center gap-2"><GraduationCap size={18} className="text-[#FC7303]" /><h2 id="lms-settings-title" className="text-lg font-black">LMS integration</h2></div>
    <div className="space-y-3 text-xs leading-5">
      <div className="rounded-2xl bg-[#FAF8F4] p-3"><h3 className="font-black">SCORM 1.2 · Available</h3><p className="mt-1 text-[#625C55]">Publish a lesson and download its SCORM package for Moodle, Docebo, TalentLMS, Absorb, or Cornerstone. Upload the ZIP to your LMS to track progress, scores, completion, and resume state.</p></div>
      <div className="rounded-2xl bg-[#FAF8F4] p-3"><h3 className="font-black">Hosted embed · Available</h3><p className="mt-1 text-[#625C55]">Publish a lesson to generate iframe code for Canvas, LifterLMS, or your portal. Embedding alone does not send grades to the LMS gradebook.</p></div>
    </div>
    <div className="mt-4 rounded-2xl bg-[#FAF8F4] p-3 text-xs leading-5">
      <h3 className="font-black">Canvas / Moodle LTI 1.3</h3>
      <p role="status">{configurationError || (configuration ? configuration.configured ? 'Server registration configured. Validate a launch from your LMS.' : 'Server registration needed.' : 'Checking server registration?')}</p>
      {configuration?.loginUrl && <><dl className="mt-2 space-y-2">{[['Login URL', configuration.loginUrl], ['Redirect / launch URL', configuration.launchUrl], ['Public JWKS URL', configuration.jwksUrl]].map(([label, value]) => <div key={label}><dt className="font-bold">{label}</dt><dd><input aria-label={label} readOnly value={value || ''} className="w-full rounded-lg border border-black/10 bg-white p-2 font-mono text-[11px]" onFocus={event => event.target.select()} /></dd></div>)}</dl><p className="mt-2">Grade sync: {configuration.registrations.some(item => item.gradeSyncEnabled) ? 'Enabled in server registration; the LMS must grant score access.' : 'Disabled in server registration.'}</p></>}
    </div>
    <form onSubmit={save} className="mt-5 space-y-3">
      <h3 className="text-sm font-black">LTI 1.3 metadata</h3>
      <p className="text-xs leading-5 text-[#625C55]">Record your LMS registration details here. An administrator must also configure the matching server registration to enable verified launches.</p>
      <fieldset disabled={saving} className="space-y-3">
        {fields.map(([key, label, placeholder]) => <label key={key} className="block text-xs font-bold text-[#625C55]">{label}<input type={key.endsWith('Url') ? 'url' : 'text'} maxLength={2048} value={metadata[key]} placeholder={placeholder} onChange={event => { setMetadata(current => ({ ...current, [key]: event.target.value })); setMessage(''); setError(''); }} className="mt-1 block w-full rounded-xl border border-black/15 bg-white px-3 py-2 text-sm font-normal text-[#101010] focus:outline-none focus:ring-2 focus:ring-[#FC7303]" /></label>)}
      </fieldset>
      {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
      {message && <p role="status" className="text-xs text-emerald-700">{message}</p>}
      <div className="flex gap-2"><button type="submit" disabled={saving || !dirty} className="rounded-xl bg-[#FC7303] px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{saving ? 'Saving…' : 'Save metadata'}</button><button type="button" disabled={saving || !dirty} onClick={() => { setMetadata(Object.fromEntries(fields.map(([key]) => [key, organization.ltiConfig?.[key] || ''])) as typeof metadata); setError(''); setMessage(''); }} className="rounded-xl border border-black/15 px-3 py-2 text-xs font-bold disabled:opacity-50">Reset</button></div>
    </form>
  </section>;
}
