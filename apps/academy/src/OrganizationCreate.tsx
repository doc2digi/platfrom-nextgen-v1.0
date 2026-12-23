import { useState, type FormEvent } from 'react';
import { emptyOrganization, organizationTypes, validateOrganization, type OrganizationDetails } from './organizationDetails';

export function OrganizationCreate({ create, done, self = false, contact, initial, editing = false, cancelHref }: { create: (details: object) => Promise<unknown>; done: () => void; self?: boolean; contact?: { name: string; email: string }; initial?: OrganizationDetails; editing?: boolean; cancelHref?: string }) {
  const [value, setValue] = useState({ ...emptyOrganization, ...initial, ...(contact ? { adminName: contact.name, adminEmail: contact.email } : {}) });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const update = (key: keyof typeof value, next: string) => setValue(current => ({ ...current, [key]: next }));
  const field = (key: keyof typeof value, label: string, required = false, type = 'text') => <label>{label}{required ? ' *' : ''}<input type={type} required={required} readOnly={self && key === 'adminEmail'} maxLength={key === 'address' || key === 'website' ? 500 : key === 'adminEmail' ? 254 : key === 'name' ? 160 : 120} autoComplete={key === 'adminEmail' ? 'email' : key === 'phoneNumber' ? 'tel' : undefined} value={value[key]} onChange={event => update(key, event.target.value)} /></label>;
  async function submit(event: FormEvent) {
    event.preventDefault(); if (busy) return;
    const result = validateOrganization(value);
    if (!result.details) { setError(result.error!); return; }
    setBusy(true); setError('');
    try { await create(result.details); done(); }
    catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }
  return <section className="academy-organization-create" aria-labelledby="organization-create-title">
    <h2 id="organization-create-title">Organization details</h2><p>{editing ? 'Update this organization’s details.' : 'Set up an organization in Academy.'} Fields marked * are required.</p>
    <form onSubmit={event => void submit(event)}>
      <fieldset disabled={busy}><legend>Organization information</legend><div className="academy-organization-fields">
        {field('name', 'Organization name', true)}
        <label>Organization type *<select value={value.type} onChange={event => update('type', event.target.value)}>{organizationTypes.map(type => <option key={type}>{type}</option>)}</select></label>
        {field('website', 'Website', false, 'url')}
      </div><label>Description<textarea rows={3} maxLength={1500} value={value.description} onChange={event => update('description', event.target.value)} /></label></fieldset>
      <fieldset disabled={busy}><legend>Organization administrator</legend><div className="academy-organization-fields">{field('adminName', 'Contact name', true)}{field('adminEmail', 'Contact email', true, 'email')}{field('phoneNumber', 'Phone number', false, 'tel')}</div><p className="academy-access-help">{editing ? 'Changing contact details does not transfer administrator access or send an email. Use People & Permissions to change roles. Changing an unaccepted invitation’s email invalidates the old link; resend it from Organizations.' : self ? 'You will become the organization administrator using your signed-in Academy email.' : 'We will email this person an invitation to sign in and join as the organization administrator.'}</p></fieldset>
      <fieldset disabled={busy}><legend>Location</legend><div className="academy-organization-fields">{field('address', 'Street address')}{field('city', 'City')}{field('state', 'State or region')}{field('country', 'Country')}{field('postalCode', 'Postal code')}</div></fieldset>
      {error && <p role="alert" className="academy-message">{error}</p>}
      <div className="academy-organization-actions"><button type="submit" className="academy-button" disabled={busy}>{busy ? editing ? 'Saving changes…' : 'Creating organization…' : editing ? 'Save changes' : 'Create organization'}</button><a href={cancelHref || (self ? '/' : '/admin/platform/organizations')} aria-disabled={busy} onClick={event => { if (busy) event.preventDefault(); }}>Cancel</a></div>
    </form>
  </section>;
}
