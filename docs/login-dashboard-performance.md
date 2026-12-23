# Login to dashboard loading

Existing-account startup now runs profile, organization invitation and account-access reads concurrently. The separate `/api/platform/access` request is removed from AuthProvider: `/api/rbac/me` already returns authoritative platform access. First-time account creation resolves access again after the profile is created, so persona and onboarding rules remain correct.

Google and email-code completion join an account load already started by Firebase's auth listener. This only shares work currently in progress for the same Firebase User and persona; it does not cache permissions across visits or accounts. Explicit profile refresh, retry and live role changes still force fresh tokens and invalidate older loads. Sign-out, unmount, failures and timeouts retain the guarded lifecycle. Email-code and invitation completion use the freshly signed-in token instead of forcing a second refresh.

The RBAC endpoint reuses the profile/membership resolution completed by authentication middleware for that same request. Revocation, suspension, roster membership and tenant checks still run on every new request. Responses use private, no-store caching.

Organization invitation discovery now queries the existing `members.email` collection-group index instead of loading all organizations and querying every roster. Only matching organization documents are read. Existing token, expiry, archived-organization and accepted-membership checks remain. Missing-index errors fall back to the former discovery path; other failures remain visible. No index or application deployment was performed for these changes.

ProjectProvider template loading no longer restarts when the default initialTemplates array changes identity on a provider render. Dashboard edits and unrelated state updates therefore do not trigger repeated template downloads.

Append `?traceLoad=1` when loading the app to inspect account profile, invitation, access and total hydration measures in the timing panel. Parallel spans overlap and should not be added. Production speed improvements must be measured after deployment; these changes do not remove identity-provider, network or hosting cold-start time.
