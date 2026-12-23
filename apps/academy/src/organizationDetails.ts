export const organizationTypes = ['School', 'College or university', 'Coaching institute', 'Training provider', 'Company', 'Other'] as const;
export const emptyOrganization = { name: '', type: 'School', adminName: '', adminEmail: '', phoneNumber: '', website: '', address: '', city: '', state: '', country: 'India', postalCode: '', description: '' };
export type OrganizationDetails = typeof emptyOrganization;
export function validateOrganization(input: unknown): { details?: OrganizationDetails; error?: string } {
  if (!input || typeof input !== 'object') return { error: 'Enter the organization details.' };
  const raw = input as Record<string, unknown>;
  const details = Object.fromEntries(Object.keys(emptyOrganization).map(key => [key, typeof raw[key] === 'string' ? raw[key].trim() : ''])) as OrganizationDetails;
  if (!details.name || details.name.length > 160) return { error: 'Enter an organization name of up to 160 characters.' };
  if (!organizationTypes.includes(details.type as typeof organizationTypes[number])) return { error: 'Choose an organization type.' };
  if (!details.adminName || details.adminName.length > 120) return { error: 'Enter the primary contact name.' };
  details.adminEmail = details.adminEmail.toLowerCase();
  if (details.adminEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.adminEmail)) return { error: 'Enter a valid contact email.' };
  if (details.phoneNumber && !/^\+?[\d ()-]{7,25}$/.test(details.phoneNumber)) return { error: 'Enter a valid phone number.' };
  if (details.website) {
    try { if (!['https:', 'http:'].includes(new URL(details.website).protocol)) throw new Error(); }
    catch { return { error: 'Enter a website starting with https:// or http://.' }; }
  }
  if (details.description.length > 1500 || details.address.length > 500 || details.website.length > 500 ||
    [details.city, details.state, details.country, details.postalCode].some(value => value.length > 120)) return { error: 'Some organization details are too long.' };
  return { details };
}
