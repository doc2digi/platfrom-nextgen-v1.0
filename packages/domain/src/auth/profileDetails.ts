export const cleanName = (value: unknown) => typeof value === 'string'
  ? value.normalize('NFC').replace(/[\u200B\uFEFF]/g, '').trim().replace(/\s+/g, ' ')
  : '';
export function validAccountName(value: unknown) {
  const name = cleanName(value);
  return name.length <= 120 && (name.match(/\p{L}/gu)?.length || 0) >= 2 && /^[\p{L}\p{M} .\u2018\u2019'\u2010\u2011\u200C\u200D\-]+$/u.test(name);
}
export function confirmedFullName(profile: { fullName?: string; fullNameConfirmed?: boolean } | undefined | null) {
  return profile?.fullNameConfirmed === true && validAccountName(profile.fullName) ? cleanName(profile.fullName) : null;
}
