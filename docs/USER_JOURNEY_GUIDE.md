# VLearn user journeys and verification guide

Reviewed: 4 October 2026. This guide describes the current repository implementation, including the local routing fixes. It does not establish that these changes are deployed.

## 1. Verification scope and result

Reviewed the authentication provider, route guards, setup screens, organization invitation and provisioning APIs, platform user management, lesson invitations, guest learning, role permissions, and learner library.

Evidence collected:

- Unified new-user policy: **35 targeted tests passed across 4 files**, covering Google/email-code defaults from registration and sign-in, setup routing after both methods, existing learner/admin profile preservation, and stale Google persona preferences. TypeScript and production web/server build passed.

- Unified platform support creation: **11 targeted tests passed across 2 files**, covering both creation endpoints, support profile/claims and audit/welcome parity, required reason/email configuration, denied non-admin creation, duplicate identities, delivery failure, and the directory creation action. TypeScript and production web/server build passed.

- Guarded account hydration: **43 targeted tests passed across 3 files**, covering failures in tokens/profiles/platform checks/invitations/access/profile creation, retry and sign-out, live subscription failures, token refresh failures, 30-second timeout recovery, stale results after sign-out/account switches, and blocked routing while failed. TypeScript and production web/server build passed.

- Member record reuse: **34 targeted tests passed across 3 files**, including expired/revoked re-invites with stable IDs, stale-token rejection, preserved credit usage, seat counts, legacy duplicate selection, suspended-member denial, and transaction duplicate checks. TypeScript and production web/server build passed.

- Optional teammate recovery: **7 targeted tests passed across 2 files**, covering organization/platform wizard completion despite invite failure, independent outcomes, per-email retry errors, email resend, lost-response reconciliation, and account/workspace isolation. TypeScript and production web/server build passed. Failed invitation recovery persists in the originating browser tab for the signed-in account.

- Atomic workspace creation/recovery: **26 targeted tests passed across 2 files**, including claim failure after commit, stable organization IDs/settings on retry, platform invitation replay after provisioning, transaction rollback, key conflicts, and browser retry-key retention. TypeScript and production web/server build passed.

- Idempotent acceptance/recovery: **34 targeted tests passed across 3 files**, covering response loss, profile refresh failure, reopening accepted links, claim failure after commit, UID binding, revoked/suspended access, unchanged roster/seat count, and token rotation during the transaction. TypeScript and production web/server build passed.
- Invitation recovery UI: **16 targeted tests passed across 3 files**, covering resolved empty visits, hydration, unavailable links, lookup errors/retry, invited-email sign-in, resend guidance, and back navigation. TypeScript and production web build passed. The latest full-suite result below includes this UI update.
- Latest full Vitest suite after guarded account hydration/recovery: **270 tests passed across 80 files** (`npm.cmd exec vitest run -- --maxWorkers=2`).
- Invitation link matching: **24 targeted tests passed across 4 files**. Coverage verifies multiple pending organizations for one email, fresh-link precedence over saved tokens, transport of the opened token with authenticated identity, no fallback on mismatch/expiry/wrong email, and acceptance after re-invitation with an older revoked record. The final acceptance change passed a further **20-test rerun** across server, service, and screen tests.
- Suspension coverage: **8 server tests passed** for current-profile suspension, tenant controls, suspended/revoked membership, reactivation with existing tokens, pending invitation acceptance, suspended roster fallback, and unavailable status lookups.
- Pending provisioning validation: **25 tests passed across 3 files** after adding re-invitation coverage. Seven provisioning tests cover all four organization roles, preserved existing accounts, individual learner invitations, and delivery failure. Pending metadata cannot establish tenant access; acceptance clears it and assigns active organization claims.
- Token-refresh change validation: **29 tests passed across 5 files**, covering authentication hydration, promotion/demotion, server membership authority despite stale claims, balance-only updates, unavailable server access, invitation redemption, and passwordless sign-in. TypeScript and the production web/server build passed.
- Added organization journey coverage: **18 tests passed** for invitation discovery/acceptance, role restrictions, duplicates, personal-account learner conflicts, invalid tokens, cross-organization conflicts, expiry, delivery failure, self-created workspaces, platform-nominated administrators, resend, revoke, rejection of pending/inconsistent membership authority, and stale roles.
- Firestore emulator security coverage: **6 tests passed**, checking pending denial, blocked self-activation, accepted administrator reads, stale role claims, inactive/mismatched access, archived tenants, and suspension/reactivation of an existing authenticated session.
- Added platform provisioning coverage: **4 tests passed** for active organization assignment, individual learner creation, welcome delivery failure, and non-platform access rejection.
- Browser suite: initially **8 of 9 passed**. The remaining test expected obsolete sign-in/register headings. Updated its assertions to the current passwordless headings and reran it: **1 of 1 passed**. All nine cases have passed across these runs.
- TypeScript validation: **passed** (`npm.cmd run lint`).
- Production web and server build: **passed** (`npm.cmd run build`).
- Organization routing coverage verifies scoped destinations, legacy bookmark redirects before rendering, route recognition, navigation links, and preserved individual destinations. The latest browser run passed eight cases; its timed-out narrow-viewport case passed on an isolated rerun.

The added server tests execute route handlers against mocked Firebase/email dependencies. Browser tests use the project's demo/fixture sessions. Actual Google OAuth, inbox delivery, production Turnstile, deployed Firestore rules/indexes, and real multi-user invitation acceptance still require the manual checks in section 14. Passing tests do not mean every journey is free of defects; findings are listed in section 13.

## 2. Three account entry paths

| Entry path | Who initiates it? | When is an account created? | Is invitation acceptance required? |
| --- | --- | --- | --- |
| Self-registration | User | Email-code verification, or Google sign-in/profile initialization | No; first-time setup applies |
| Platform user creation | Platform admin | Immediately when creation succeeds | No; assigned access is active |
| Organization invitation | Organization admin, permitted creator, or platform admin | New invitees are provisioned during invitation email delivery | Yes; membership remains invited until acceptance |
| Lesson invitation | Authorized lesson owner | On email-proof redemption if no account exists | Lesson redemption only; no organization membership is granted |

**Authentication, organization membership, and lesson access are separate steps.** A welcome email is not a password, and a lesson invitation is not a team membership invitation.

## 3. Shared sign-in and destination rules

Account sign-in uses Google or a six-digit email code. No password creation/reset step is part of the current journey.

For email sign-in:

1. Open `/auth/sign-in` or `/auth/register`.
2. Complete Turnstile when configured; enter your email. Registration also collects a name and agreement to terms.
3. Request a code. It expires after ten minutes and permits up to five incorrect attempts.
4. Submit the code. The server verifies and consumes it once, creates/reuses the Firebase identity, and returns a custom token.
5. The client signs in and shows a loader while profile, platform access, scoped access, and invitations resolve.
6. The router chooses the destination. Pending organization invitations take priority over ordinary first-time setup. Invite/embed lesson routes have their own flow; an explicit public lesson return can take priority over workspace routing.

Existing profiles are preserved during email-code sign-in, including UID, credits, role, organization, and progress. Legacy password credentials are unlinked after successful email proof; password-provider sessions are rejected.

| Resolved account role | Ordinary landing page |
| --- | --- |
| Platform admin | `/admin/platform` |
| Platform support | `/app/support` |
| Organization admin | `/app/org/admin` |
| Organization creator | `/app/org/home` |
| Organization support | `/app/org/support` |
| Organization learner | `/app/org/learn` |
| Individual creator | `/app/home` |
| Individual learner | `/app/learn` |

Organization home/library/support URLs are canonical for organization roles. Old `/app/home`, `/app/learn`, and `/app/support` bookmarks redirect to their organization equivalents before page rendering; individual accounts opening those organization URLs return to their individual destinations. Shared lesson editor, account, billing, and analytics URLs retain their existing paths and permission checks.

First-time setup is `/auth/setup`; pending membership acceptance is `/auth/invitation`. A published learner session stays in its lesson flow instead of being sent to creator onboarding.

## 4. New individual user and first-time setup

### Register using an email code

1. Open `/auth/register`, agree to terms, enter name/email, and request a code.
2. Verify the code. A new creator profile starts with `onboardingCompleted: false`.
3. Wait for account resolution; arrive directly at `/auth/setup`.
4. Choose one of the three options below.

| Setup choice | Save action | Next page | Completion timing |
| --- | --- | --- | --- |
| Create lessons | Educator persona and completed onboarding | `/app/home` | When the choice is saved |
| Start learning | Student persona and completed onboarding | `/app/learn` | When the choice is saved |
| Create a workspace | Educator persona | `/app/org/onboard` | After workspace creation succeeds |

**New-user policy:** A new ordinary account requires setup regardless of authentication method or whether the user opens sign-in or registration. Google and unknown-email code sign-in use the same initial personal creator/educator defaults, 20 initial credits, and `onboardingCompleted: false`. The user chooses **Create lessons**, **Start learning**, or **Create a workspace** at `/auth/setup`; authentication alone does not select a completed learner account. Existing profiles retain their role, scope, credits, progress, and onboarding status. Invitation discovery still takes priority over setup.

### Register/sign in using Google

Google authenticates the identity, then the app reuses its profile or initializes one through `/api/account/profile`. A new ordinary profile goes through setup. Existing active admin-created profiles retain assigned access; pending invitees retain individual scope until acceptance. Use the exact invited/provisioned Google email; a different address is a different account.

## 5. User creates a team workspace

1. Choose **Create a workspace** on setup.
2. The wizard at `/app/org/onboard` has four stages: Workspace, Access, Integrations, Review.
3. Supply workspace name/slug and administrator name/email. For a non-platform user, the administrator email must equal the signed-in email.
4. Add at least one approved email domain. LTI and webhooks are optional; enabling them requires HTTPS endpoint details.
5. Submit the review. `/api/org/onboard` creates the organization and administrator membership/access record, then saves organization scope, organization-admin role, and completed onboarding to the user's profile.
6. Optional listed teammates are invited. The client refreshes the profile and opens `/app/org/admin`.

Choosing the wizard alone intentionally leaves onboarding incomplete. A reload before creation may send the user back to setup. The wizard currently keeps entered details in component state rather than a persisted draft.

**Recent fix:** the router previously allowed navigation to the wizard but rendered a loading guard over it because onboarding was incomplete. The guard now allows this setup destination. Save errors on the choice screen are also visible and retryable.

## 6. Platform admin creates an organization and its administrator

1. Sign in as a platform admin; open organization management at `/admin/platform/organizations` and start workspace creation.
2. Enter a separate organization-admin name/email. The platform admin stays platform-scoped.
3. Submit the wizard. The organization is created, with the nominated administrator in **invited** status.
4. A new nominated administrator gets a pre-provisioned account/profile and a passwordless welcome email containing the secure organization invitation link. An existing administrator profile is rejected for this creation path; use a different email.
5. The nominated administrator opens the link, authenticates with the invited email, and accepts the invitation as in section 8.
6. On acceptance, membership becomes active and the administrator opens `/app/org/admin`.
7. The platform admin sees the creation-success page and returns to platform organization management.

Do not interpret organization creation as the nominated administrator having accepted membership. Administrator email is contact metadata, not an authorization source. Tenant authority requires active server-maintained membership/access after acceptance.

## 7. Platform admin directly creates a user

1. Open `/admin/platform/users` and create a user.
2. Supply name, email, role, and an administrative reason. Select an organization for organization roles only.
3. `/api/platform/users` creates the Firebase identity without a password, assigns claims/profile, and marks onboarding complete.
4. For organization roles, it creates **active** member and `memberAccess` records, checking organization existence, suspension, and seat capacity.
5. The system records an audit event and sends a passwordless welcome email.
6. The user opens the welcome link and signs in with Google or an email code using that email.
7. After account resolution, the user goes to the role's landing page in section 3. No invitation-acceptance screen is required.

Recovery:

- Duplicate Firebase email: creation returns a conflict; edit the existing user instead.
- Email configuration absent: creation is rejected before provisioning.
- Welcome delivery fails: the account remains created; the UI offers **Resend welcome email**. Do not create the same user again.
- Organization missing/suspended/full: assignment is rejected.

The platform directory also supports role/scope/access changes with a reason. It protects platform-admin access from edits and rejects self access changes. See section 13 for session-refresh and suspension gaps; do not assume a saved change is immediately enforced everywhere.

## 8. Organization admin invites a new teammate

### Administrator's steps

1. Open the organization's member management from `/app/org/admin` or `/app/org/admin/users`.
2. Enter email/name, select the role, and send the invitation.
3. The API checks the actor's organization authority, duplicates, and seat availability.
4. It creates an **invited** member with a hashed invitation token and a seven-day expiry. Invited members reserve seats.
5. For a new email, invitation delivery provisions a Firebase identity/profile without a password and sends a welcome email with the secure invitation link. Pending organization invitees have individual role/scope, incomplete onboarding, and separate `pendingMembership` metadata until acceptance. The roster remains the authority for invitation expiry and revocation.
6. Confirm delivery status. A failed email leaves the invitation/member in place; resend it rather than creating another duplicate.

The current member UI offers administrator, creator, and learner roles. The API also accepts organization support. Organization creators may invite **learners only**; they cannot assign admin/creator/support roles.

### Invitee's steps

1. Open the newest email link: `/auth/sign-in?organizationInvite=<secure-token>`.
2. The sign-in screen stores the token in the same browser tab's session storage.
3. Sign in using the **invited email**, with Google or an emailed code. A different email does not find this invitation.
4. Wait for profile/access/invitation resolution. Arrive at `/auth/invitation` rather than a transient creator dashboard.
5. Review the organization and assigned role, then select **Accept invitation**.
6. The API validates the signed-in email, token, expiry, existing organization, organization existence, and seat availability.
7. Acceptance changes membership to active, creates the UID-based access record, saves organization role/scope and completed onboarding, clears `pendingMembership`, and updates Firebase claims including orgId and the accepted role persona.
8. The client refreshes the profile and shows **Invitation accepted**. Select **Open workspace** to reach the role destination.

Initial acceptance requires both the authenticated invited email and the emailed token. Ordinary sign-in without the secure link can discover a pending invitation, but cannot accept it; reopen the email link in the same tab. When there are multiple pending invitations, the opened link selects the organization by token plus email. Opening a newer link replaces the previous saved token; invalid or expired links never select another pending organization.

If acceptance succeeded but the response or profile refresh failed, retry safely. Existing active roster and UID access establish the same member; the server refreshes claims without recreating membership or consuming another seat. A newly accepted link retains a hash/UID receipt, so reopening it offers workspace recovery. The client keeps the link until profile synchronization succeeds and opens the role destination only after resolving the accepted organization profile. Revoked, suspended, and archived membership cannot be restored through acceptance retries.

## 9. Organization invitation for an existing user

- Existing individual creators may be invited as organization creators/admins/support. Acceptance converts their profile to organization scope while retaining identity and existing unrelated profile fields.
- Existing personal accounts cannot be invited as organization learners: the invitation API returns `PERSONAL_ACCOUNT_EMAIL_CONFLICT`.
- A user already belonging to another organization cannot accept an invitation to a different organization; acceptance returns `ALREADY_IN_ORGANIZATION`.
- Already active or already invited members in the same organization cannot receive a duplicate invite through the normal create-invite path.
- Existing users receive an organization invitation email rather than being provisioned again.
- **Not now** clears the invitation from the current client state and leaves the server invitation pending. It can appear again on a later sign-in. New users may still need individual setup.

The current model primarily represents one active organization per user. It is not a complete multi-workspace switcher.

## 10. Invitation expiry, resend, revoke, and recovery

| Situation | Current recovery |
| --- | --- |
| Seven-day organization invitation expires | Ask an organization admin to resend; discovery marks expired invitations accordingly |
| Organization invitation email fails | Admin resends from member management; member remains pending |
| Admin resends | A new token/expiry replaces the old token; use the newest email |
| Admin revokes | Pending token is cleared; the old link cannot activate membership |
| Wrong logged-in email | Sign out, reopen the invite, and authenticate with the invited email |
| Wrong/missing token | Reopen the newest secure email link; regular sign-in alone is insufficient |
| Organization already assigned elsewhere | An admin must resolve account assignment; the invitation cannot silently move the user |
| Seat limit exceeded | Admin must free/increase capacity before the user can join |
| Profile still synchronizing after acceptance | UI reports synchronization failure; see retry/idempotency finding below |

## 11. Lesson invitation and learner journey

Lesson invitations are separate from organization membership invitations.

1. An authorized lesson owner publishes a lesson and sends learner invitations from its publishing/share controls.
2. Sending the lesson invitation stores a lesson-scoped invitation and delivers `/invite/<token>`. It does not pre-create the recipient's account or generate a temporary password.
3. An already signed-in user with the matching verified email can redeem and open the lesson directly.
4. A signed-out user selects **Send verification code**. A six-digit code is sent only to the invitation's stored recipient, with no email entry needed. It is valid for 15 minutes from request and is single-use; the expiry does not limit lesson time.
5. Enter the code on the invitation page and select **Verify email and start learning**. Verification permits five attempts, and sending codes is rate limited. A replacement code invalidates the previous one.
6. The server creates/reuses the identity, preserves existing role/claims, consumes the proof, records enrollment/session, and returns lesson access.
7. The client opens `/embed/<deploymentId>`. Existing creator/admin accounts keep their workspace role.
8. Progress is saved to the account's lesson session; repeat visits reuse progress rather than replacing it. Redeemed invitations can allow continuation after their original pending expiry, provided access is not revoked and the lesson remains available.

Invalid, expired, consumed, or locked codes require a new code. Older emails containing a sign-in secret still open the invitation page, but that secret no longer grants access; request a fresh code. Wrong-email accounts must switch accounts. Revoked invitations, disabled identities, unavailable lessons, and workspace learner quotas can block access.

Individual learners use `/app/learn` and organization learners use `/app/org/learn` to access their library and continue enrolled lessons. Membership grants visibility to appropriate organization lessons; a lesson invite grants only that lesson. Named certificates, AI features, and cloud notes also require the applicable account/access/entitlement checks.

## 12. Public guest learning, creators, support, and sign-out

### Free public lesson

1. Open a published free-platform lesson at `/embed/<deploymentId>`.
2. Select **Start as guest** and complete the human check when required.
3. An HttpOnly browser cookie binds a seven-day guest record. This creates no Firebase user/profile.
4. Continue learning in that browser. Guest records are limited and expire; private/organization/invite-only lessons do not support this guest start.
5. Choose sign-in to save learning. The explicit return route brings the account back to the lesson and the guest upgrade merges progress into existing account progress.
6. A transferred guest record cannot be claimed by another account. Guest access does not provide account-only AI, named certificates, or cloud notes.

### Creator

Individual creators enter `/app/home` and organization creators enter `/app/org/home`, create/manage lessons, edit interactions, preview learner view, and publish/share lessons. Organization creators work within their assigned organization and can invite learners; organization administration and billing remain role restricted. Browser smoke tests cover lesson creation, editor/learner navigation, sharing controls, and narrow-screen learner view, rather than live publishing/email delivery.

### Support

Organization support staff land on `/app/org/support`; platform support staff land on `/app/support`. Organization help links also use `/app/org/support`. They do not gain creator or platform-management rights merely by being support staff. To create platform support staff, open **Platform Users ? Create user**, choose **Platform support**, enter name/email and an administrative reason, and leave organization unassigned. This creates a passwordless Firebase identity, platform-scoped profile/claims, completed onboarding, an audit event, and a welcome email. The user signs in with Google or an email code and lands at `/app/support`. Failed email delivery uses the directory's **Resend welcome email** action.

`POST /api/platform/support-staff` is a compatibility alias for that same provisioning handler. It accepts `email`, optional `name`, and required `reason`; it always provisions `platform_support` and rejects organization assignment. It returns `uid`, `emailSent`, and compatibility `staff` metadata. New creation does not write a separate `platformStaff` roster record. Existing legacy roster entries continue to resolve support access. If the email already has an identity, edit its role in Platform Users rather than creating it again.

### Returning users and sign-out

Returning accounts resolve role/profile/invitations before routing. `/auth/sign-out` signs out; protected app/platform routes require an authenticated active session. The provider also checks its seven-day inactivity timeout, but its activity timestamp is in memory and is not a durable cross-restart inactivity policy.

## 13. Issues found and remaining work

These are code-review findings, not claims of production incidents. No broad permissions/provisioning redesign was performed as part of this documentation task.

| Priority | Finding | Evidence and consequence | Recommended change |
| --- | --- | --- | --- |
| Fixed | Nominated admin ownership fallback | Server role resolution, organization APIs, billing/credits, and Firestore rules no longer grant authority from `adminEmail` | Active roster membership and UID access are required; tenant/roster writes use server APIs |
| Fixed | Stale claims after membership/role change | Server middleware and `/api/rbac/me` derive organization role from active roster membership. Account refresh forces a fresh ID token after acceptance/workspace creation; live profile authority changes refresh tokens and server access | Balance-only profile updates preserve server-resolved access; unavailable server resolution does not grant organization permissions from profile fields |
| Fixed | Suspension was not consistently enforced by authentication | Shared current-status checks now reject suspended accounts, suspended/revoked organization access, and suspended tenant controls in authentication and organization resolution. Suspended membership does not become personal access | Passwordless issuance and lesson redemption use the same checks; database rules reject existing sessions after suspension. Platform administrators retain management access to suspended tenants for recovery; their own account suspension is enforced |
| Fixed | Provisioned invitees previously carried organization role/scope | Newly provisioned organization invitees have individual role/scope, no organization claim/active profile orgId, free tier, and incomplete onboarding. `pendingMembership` stores intended organization/role separately | Acceptance activates membership/access, assigns organization profile/claims, completes onboarding, and clears pending metadata. Historical profile/claim fields still confer no authority without active membership/access |
| Fixed | Multiple pending invitations were not matched to the opened token | Discovery now matches the signed-in email and opened token against an invited member's stored hash, skipping revoked records and archived tenants. A token mismatch/expiry returns no invitation, without falling back to another organization | Newly opened links replace stale saved tokens. The acceptance screen rechecks the token, shows the matched organization, and accepts with that same token; ordinary sign-in still discovers invitations by email but requires the secure link to accept |
| Fixed | Missing/expired invitation page could spin indefinitely | Loading now reflects auth hydration or an active token lookup. Resolved empty visits, unavailable/expired links, and lookup errors have explicit recovery states | Retry discovery, sign out and sign in with the invited email while preserving the link, view administrator resend guidance, or clear the link and return to setup/workspace. Resending remains an administrator action |
| Fixed | Accepted invitation was not safely retryable after client failure | Acceptance returns success for the same verified member with active roster/UID access, refreshes claims from current membership, and preserves join time/seat count. Token, expiry, profile conflicts, tenant status, and membership status are rechecked within the transaction | An accepted token hash/UID receipt enables reopening the original link. The client preserves the token until profile sync succeeds and offers retry/open-workspace recovery after refresh or response failures; revoked/suspended access cannot be reactivated by retry |
| Fixed | Workspace creation is atomic and safely retryable | Organization, administrator membership, UID access, profile transition, and actor-scoped creation receipt commit in one transaction. The browser retains its idempotency key until setup finishes. | Retries return the original workspace, preserve settings, and reconcile claims from active membership. Changed details with the same key are rejected; claim failures return a recoverable 503. Platform retries avoid duplicate delivered invitations. |
| Fixed | Optional teammate invitations do not block workspace completion | Each invitation completes independently. Failed requests and failed email deliveries are saved for the signed-in account in this browser tab; successful invitations remain in the roster. | The wizard opens the organization workspace (or returns platform admins to Organizations). A recovery panel shows each failed email and its error with a retry action. Retry checks the roster, resends existing pending invitations, and avoids duplicating sent invitations or active members. |
| Fixed | Re-invitations reuse existing member records | New invitations use an email-derived member ID. Expired/revoked records are reused; duplicate checks examine every matching roster record inside the transaction, including concurrent changes. Old acceptance/revocation fields and tokens are replaced, while credit usage is preserved. | Discovery ignores expired pending records and acceptance matches the opened token to a valid pending invitation. Legacy duplicate history remains stored but cannot hide active/pending/suspended membership or the valid invitation. |
| Fixed | Failed account hydration resolves to recovery | Token, platform access, profile creation/reads, invitations, permissions, and live authority refreshes share one guarded lifecycle with loading/resolved/failed states. Stalled reads time out after 30 seconds, and obsolete attempts cannot overwrite a new session. | Account/auth routes show a retry and sign-out screen on failure. Routing stays blocked until the entire account resolves; retry refreshes the ID token and re-runs account checks. Subscription errors use the same recovery state. |
| Fixed | "Not now" destination ignored role | The skip destination now initializes from the current account role | First-time onboarding guards still apply when required |
| Fixed | Platform support creation uses one provisioning flow | Platform Users ? Create user ? Platform support is the canonical operator action. The older roster endpoint and client helper now delegate to the user provisioning flow. | Both require a reason and email configuration, provision identity/profile/claims, audit creation, and send the same welcome email. Failed delivery retains the account and supports resend; duplicate emails require editing the existing account. |
| Fixed | Google and email-code entry share the new-user setup policy | New ordinary accounts start with shared personal creator/educator defaults, 20 initial credits, and incomplete onboarding, even from the sign-in form. Existing/provisioned profiles are preserved. | Both methods resolve to setup (or a pending invitation) before entering a workspace. Authentication does not auto-complete learner onboarding. |

Recent confirmed routing fixes are separate from these findings: no intermediate creator dashboard while authentication hydrates, and no endless loading guard over the team-workspace wizard.

## 14. Manual acceptance checklist before release

Use a test organization and disposable inboxes. These checks send emails and create real identities; they were not executed against live services in this review.

| Case | Actions | Required result |
| --- | --- | --- |
| New individual creator | Register with code → Create lessons | Loader → setup → creator home; reload retains choice |
| New individual learner | Register → Start learning; also test unknown-email sign-in | Learner home, no creator editor access |
| Google registration | New Google account → each setup choice | Same explicit setup policy; existing provisioned role preserved |
| Self-created organization | Setup → Create workspace → finish wizard | Wizard visible; active admin membership; completed onboarding; admin home |
| Platform-created individual user | Create learner/creator → welcome email → code and Google sign-in | Assigned role retained; setup skipped |
| Platform-created organization user | Create each org role → sign in | Active membership; correct role destination; tenant isolation |
| Platform-nominated admin | Create organization using new separate admin inbox → open invite → accept | Platform actor stays platform admin; invitee receives tenant access only after acceptance |
| New organization creator invitee | Org admin invites → email → code → accept → Open workspace | Correct organization, role, membership, and creator destination |
| New organization learner invitee | Invite → Google or code → accept | Learner destination; no creator/admin permissions |
| Existing individual creator invitee | Invite existing creator → accept | Same UID/progress; organization scope changes deliberately |
| Existing personal learner conflict | Try inviting a personal account as org learner | Clear conflict; no unintended account conversion |
| Wrong email or missing token | Open link under another account; sign in without invite link | No membership grant; actionable recovery |
| Expiry, resend, revoke | Expire/revoke invitation; resend expired invitation | Old token rejected; newest token works; no duplicate roster ambiguity |
| Multiple invites | Invite same email to two organizations; open second link | The page corresponds to the opened link, not first discovery result |
| Interrupted acceptance | Accept, then simulate profile refresh/network failure | Reload recovers to workspace without needing a new invitation |
| Email failure | Fail delivery on creation/invite → resend | Existing account/member preserved; no duplicate identities/workspaces |
| Role/suspension change | Change role or suspend while user has an active tab | Server and UI enforce new access immediately and consistently |
| Lesson invitation | New learner and existing creator redeem same-email lesson invites | Saved progress; existing workspace roles preserved; no membership grant |
| Guest upgrade | Guest starts lesson → sign in → return | Progress merged; different account cannot claim transferred record |
| Seat capacity | Fill seats, then create/invite/accept/resend | Capacity enforced consistently; clear error, no partial access |
| Sign-out and protected URLs | Sign out → open app/admin URL | Sign-in/welcome route; protected data unavailable |

## 15. Local setup and operational checks

For `http://localhost:3000`:

- Turnstile widget hostname allowlist must include `localhost` without protocol/port. Set local `TURNSTILE_HOSTNAME=localhost` while retaining matching widget site/secret keys. Error `110200` means the browser hostname is not authorized.
- `APP_ORIGIN=http://localhost:3000` makes organization/lesson emails point to local development. Such links work only on a device that can reach that local app; use a deployed test origin for cross-device email testing.
- Configure Firebase credentials/project, Google provider/authorized domains, email delivery, rules, and indexes. Do not place secret keys in frontend configuration.
- Configure platform-admin access through the intended signed role/allowlist. Email-domain matching alone does not activate organization membership.
- Deploy Firestore configuration with `firebase deploy --only firestore:rules,firestore:indexes --project YOUR_PROJECT_ID` after selecting the intended environment.

Organization invitation authority is also tested against the local Firestore emulator. `npm.cmd run test:rules` requires Java 21 and the Firebase CLI, uses the demo project `demo-vlearn-rules`, and sends no data to production. See [Firebase rules testing documentation](https://firebase.google.com/docs/rules/unit-tests). Existing organization users must have active roster and UID access records; an `adminEmail` match alone no longer works.

Verification commands (PowerShell):

```powershell
npm.cmd run lint
npm.cmd exec vitest run
npm.cmd run test:e2e
npm.cmd run test:rules
```

## 16. Implementation references

- [Authentication provider](../src/app/providers/AuthProvider.tsx): hydration, onboarding readiness, invitations, session state.
- [Application router](../src/app/router/index.tsx): loading/redirect guards and destinations.
- [Passwordless screen](../src/screens/public/PasswordlessAuthScreen.tsx) and [API](../src/server/passwordlessAuth.ts): email-code/Google entry.
- [First-time setup](../src/screens/public/FirstLoginSetupScreen.tsx) and [workspace wizard](../src/screens/admin/OrgOnboardingWizardScreen.tsx).
- [Invitation acceptance screen](../src/screens/public/InvitationAcceptanceScreen.tsx), [organization API](../src/server/orgRoutes.ts), and [service](../src/services/organizationService.ts).
- [Platform directory](../src/screens/admin/PlatformUserDirectoryScreen.tsx), [platform API](../src/server/platformRoutes.ts), and [welcome provisioning](../src/server/accountWelcome.ts).
- [Role permissions/destinations](../src/domain/auth/accountAccess.ts), [authentication middleware](../src/server/rbacMiddleware.ts), and [scoped access resolver](../src/server/rbacRoutes.ts).
- [Lesson invitation screen](../src/screens/public/InviteRedeemScreen.tsx), [invitation API](../src/server/learnerInviteRoutes.ts), [library API](../src/server/learnerLibraryRoutes.ts), and [public lesson API](../src/server/publicLessonRoutes.ts).
- [Passwordless rollout guide](PASSWORDLESS_ACCESS.md).
- New journey tests: [organization](../src/server/__tests__/organizationUserJourneys.test.ts), [platform creation](../src/server/__tests__/platformUserJourneys.test.ts).


## Direct assignment to an existing learner

Organization creators and administrators can assign their organization?s published lessons; individual creators can assign their own published lessons; platform administrators can assign any published lesson. Open the lesson?s publishing screen and use **Assign to existing learner**, or **Assign lesson** beside a published version in publication history. Platform administrators use **Published lessons ? Assign lesson**.

Enter the existing learner?s email and select **Find learner**. Review the returned name, email, account type, organization, active status, and user ID, then select **Assign lesson**. This read-only lookup never creates accounts or sends email. The recipient must have an active learner account with setup complete. Organization recipients require active learner membership. Unknown emails, creators, pending invitees, disabled accounts, suspended accounts, and suspended/archived publishing workspaces are rejected. Use the separate lesson invitation workflow for a new learner.

The lesson is granted immediately and appears with **Assigned to you** on the learner dashboard, even before the learner starts it. Individual learners use `/app/learn`; organization learners use `/app/org/learn`. The notification email links to that dashboard. Learners sign in normally; there is no invitation token, expiration, acceptance step, new account creation, or change to organization membership. Assignment scope follows the published lesson: organization lessons can be assigned only to active learners in that same organization; individual lessons can be assigned only to individual learners. Platform administrators follow these same recipient scope restrictions.

Notification failure does not remove access or block assignment. The assignments list shows **Assigned ? Email failed** and **Retry notification**. Repeating a successful assignment reuses the same grant and does not resend a delivered email. A pending email attempt can be retried after one minute. Repeated starts resume existing progress. Workspace monthly learner limits are checked when learning starts, following the existing library policy.

Assignments are server-managed in `lessonAssignments`, keyed by published version plus learner UID. They apply to the selected immutable published version. Archived/deleted lessons do not appear in the dashboard. Suspended or archived publishing organizations cannot serve assigned lessons. Platform deletion removes associated assignment records. No new client Firestore permissions or composite indexes are required.

## Returning to an invited lesson and opening multiple players

After acceptance, reopening an invitation displays **Invitation already accepted** and **Open lesson**. The recipient verifies a fresh email code if signed out; a matching signed-in account does not need another code. Opening again resumes the existing enrollment and progress; it does not create another enrollment. Email codes remain single use and expire 15 minutes after request. Accepted lesson access remains attached to the learner account until revoked.

Authenticated lesson playback uses one server lock per learner and published lesson, shared across enrollment records, browsers, and devices. A second player displays **This lesson is already open elsewhere**. Select **Continue here** to transfer ownership and load the saved progress. The previous player cannot save progress, interaction answers, notes, or assessment submissions after transfer. It pauses when its next heartbeat detects the transfer (within 20 seconds while connected), or immediately if a write is rejected.

Closing the player releases its own lock. If cleanup cannot reach the server, the lock expires after 90 seconds without a heartbeat. A network failure pauses the player and offers **Try again**. Preview, demo, and anonymous guest playback are excluded from this account-based lock.

Reopening an assessment resumes its existing active attempt, original questions, and original expiry time. It does not restart the timer or consume another attempt. Submitted assessments display their saved result; retakes remain subject to the creator's attempt limit and cooldown. Lock validation and grading writes run in the same server transaction. Locks are server-managed in `lessonSessionLocks`; clients receive no direct Firestore permissions for this collection.

Existing creators, organization administrators, and support accounts can take assessments for lessons in which they have valid enrollment. For example, an organization creator invited to an individual creator's lesson accepts with their existing identity, completes the lesson, takes its assessment, and earns a certificate attached to that same UID. Their workspace role, organization membership, and creator permissions are preserved. Enrollment is checked when starting and submitting; a pending or revoked invitation cannot authorize assessment access. A workspace role alone grants no right to take another lesson's assessment. Certificate-library reads return only certificates earned by the signed-in identity, regardless of its workspace role.

Individual and organization creator home dashboards include **My learning**, listing their valid lesson invitations independently of their authored projects. Pending invitations explain that acceptance happens through the invitation email. Accepted lessons show saved watch progress and start, continue, review, or revisit actions. Opening a lesson validates current access and resumes the existing server session inside `/app/learn/:deploymentId` or `/app/org/learn/:deploymentId`, according to the account's workspace scope. Creator navigation remains available, with **Back to creator dashboard** above the player. **Refresh** reloads the list and provides recovery from loading errors. Expired pending invitations and revoked invitations are excluded by the library API.

Creators also have a **My learning** link in the desktop sidebar, mobile navigation drawer, and creator tab bar. The learning list uses `/app/learn` for individual creators and `/app/org/learn` for organization creators.

When certification is enabled, the assessment waits until video playback reaches the end, then checks the configured watch percentage, required interactions, and enabled passing-score requirement. If those checks pass and completion is saved, the assessment opens. Unmet requirements at video end show the learner's current watch percentage, score, or remaining interactions and offer **Retake lesson**. Retaking a YouTube lesson resets checkpoints after the restart position so answers can be retried. If completion cannot be saved, **Retry assessment** retries that save before opening the assessment. Captions and notes appear in the resource tabs below the player for both YouTube and uploaded videos, when enabled by the creator.

## Assessment reporting for creators and administrators

Select **Assessments** in desktop or mobile workspace navigation to review learner names and emails, lesson attempts, grades, submitted answers and expected answers, passing thresholds, duration, and issued certificates. Creators and organization administrators also have the assessment records panel in Analytics when lesson analytics are shown.

| Account | Page | Reporting scope |
| --- | --- | --- |
| Individual creator | `/app/assessments` | Their own published individual lessons |
| Organization creator | `/app/org/assessments` | Their own published lessons in their active organization |
| Organization administrator | `/app/org/assessments` | All published lessons belonging to their active organization |
| Platform administrator | `/admin/platform/assessments` | Platform-wide assessment records |

Scope follows the published lesson's owner and organization, not the learner's current workspace role. For example, an invited organization creator taking an individual creator's lesson appears in that lesson owner's report. The server derives organization access from active membership, rejects suspended tenant access, and scopes lesson queries before loading learner records. Client-supplied organization/creator filters and stale attempt organization fields cannot expand access. Learner and support roles cannot use assessment reporting; their personal learning results remain separate.

## Published lessons for creators

Select **Published Lessons** in desktop or mobile navigation. Individual creators use `/app/published-lessons` to see their own individual publications. Organization creators use `/app/org/published-lessons` to see their own publications within their active organization. Organization administrators use the organization page to see all publications in their organization; platform administrators retain `/admin/platform/lessons`.

The list shows published versions, visibility, publisher, publication date, and assessment status. Search filters the visible list, and **Refresh** reloads it or recovers from errors. Owners can preview, assign an existing learner through the existing scoped assignment flow, or open **Manage publication**. Colleague publications shown to organization administrators do not offer owner-only actions. The server derives organization scope from active authenticated membership and checks tenant suspension. Drafts, archived publications, other owners' personal lessons, and other organizations' publications are excluded; client query parameters cannot widen access. Private answer keys and runtime snapshots are not returned by this listing endpoint.
