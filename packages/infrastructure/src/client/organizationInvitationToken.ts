const storageKey = 'vlearn.organizationInviteToken';

/** The newly opened link takes precedence over a token saved from another link. */
export function getOrganizationInvitationToken(): string {
  const opened = new URLSearchParams(window.location.search).get('organizationInvite')?.trim();
  if (opened) {
    sessionStorage.setItem(storageKey, opened);
    return opened;
  }
  return sessionStorage.getItem(storageKey) || '';
}

export function clearOrganizationInvitationToken() {
  sessionStorage.removeItem(storageKey);
}
