# Shared CogverseAI accounts

One Firebase Authentication UID identifies a person. A common profile is stored
in `cogverseAccounts/{uid}` in the default database. Personal billing contact
information is in `cogverseBillingCustomers/{uid}`. These namespaces are accessed
only by authenticated server APIs, never directly from browsers.

Academy retains its named `academy` database. VLearn retains its configured
database. Product `users` documents remain the authority for role, organization,
preferences, enrollment, credits, certificate names and onboarding. Global Firebase
role claims are not used to grant application administrator access. Each product
keeps its own bootstrap administrator allowlist and membership records.

## User experience

`https://auth.cogverseai.com/account` provides common name/avatar/phone settings,
personal billing contact details, a cross-product subscription overview, and
global sign-out. Only products with an existing user profile appear. Viewing
settings never enrolls a user or creates a profile in another product.

Profile edits inside either product update the common profile. Product profile
fields are retained as compatibility caches; account hydration overlays common
fields, and refocusing a product refreshes them. Certificate names remain local.

Product sign-out affects that product's browser session and prevents automatic
SSO resumption until the user chooses sign-in again. The explicit global sign-out
control revokes Firebase refresh tokens and clears the shared auth-domain cookie.
Other product tabs discover global sign-out on refocus or a protected API call.

## Billing ownership and compatibility

Shared personal billing contact is canonical. Existing subscription records,
provider IDs, webhook receipts, entitlements and balances remain in their product
database so existing payment and credit transactions stay atomic. The shared
account service reads them through an adapter with keys such as
`academy:organization:school-id` and `vlearn:individual:user-id`.

Product checkout endpoints remain the purchase/change/cancellation entry points.
They use the shared personal customer contact for personal billing context;
organization billing remains owned by its product-scoped organization. An account
can see organization billing only with an active admin roster membership and
active member-access record in that product. No balances or paid access are merged
across products, and no provider customer/subscription is recreated during sign-in.

## Existing profiles

Common profiles are initialized lazily using an existing product profile, or
the verified identity on the central account page. An existing common profile
always wins over legacy product cache fields.

Optional bulk migration (from the repository root):

```powershell
npx tsx scripts/migrate-shared-accounts.ts
npx tsx scripts/migrate-shared-accounts.ts --apply --prefer=identity
```

The first command only reports counts. `--prefer=vlearn` or `--prefer=academy`
selects that product's common profile fields when initializing missing shared
records. Existing shared records, roles, memberships, subscriptions and credits
are never overwritten. Review the conflicting-name count before applying.

## Release

The production auth endpoint returned 404 during investigation. The auth config
now explicitly rewrites `/sso` to its deployed `sso` function and `/account` to
the React entry point; the function no longer relies on a re-exported custom path.

1. Deploy the default-database Firestore rules from the repository root. The four
   central namespaces must remain server-only. Academy's separate rules stay intact.
2. Build and deploy `@cogverse/auth` including its function and redirects. Use its
   existing Firebase service-account secret and public Firebase web configuration.
3. Verify `/sso` with a trusted Origin and an OPTIONS request: expect 204 and the
   exact origin in Access-Control-Allow-Origin. It must never return HTML or 404.
4. Deploy Academy and VLearn with their API functions, then verify each product's
   Google sign-in and return path. Keep the exact custom domains in packages/types.
5. Ensure Google Sign-In is enabled and `auth.cogverseai.com` is in Firebase's
   authorized domains. Existing Firebase UIDs and databases are reused.

The Auth Netlify project was missing its Firebase Admin secret during review.
To configure only that required value from existing local credentials:

```powershell
node scripts/configure-auth-netlify.mjs
node scripts/configure-auth-netlify.mjs --apply
```

The first command is read-only. The second targets the Auth site ID, imports only
`FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON`, restricts it to production Functions,
and marks it secret. It never imports the whole local environment or prints the
credential. Override the destination with `NETLIFY_AUTH_SITE_ID` if needed.

Deploy in this order from the repository root:

```powershell
firebase deploy --only firestore:rules --project vidinteract --config firebase.json
netlify deploy --filter @cogverse/auth --site fc01b258-a71c-4ae7-9912-2ce734900523 --context production --prod
netlify deploy --filter @cogverse/academy --site c140bcde-a7bd-4df7-93e0-94e9c407f37d --context production --prod
netlify deploy --filter @cogverse/vlearn --site 6deb2b0a-6ce0-44f4-b1d5-b23c5accafbb --context production --prod
netlify deploy --filter @cogverse/website --site 19bc6b42-f3d1-4f2c-b1af-57c4927d3b52 --context production --prod
netlify deploy --filter @cogverse/training --site 4d591f10-8888-46fb-befc-2e3c76cbd8c6 --context production --prod
```

Frontend variables must never contain service-account JSON, payment secrets or
email-provider secrets. The account service uses the same trusted server Firebase
credentials as the existing SSO broker and product APIs.

There is no mandatory bulk billing migration: the adapter preserves the existing
authoritative ledgers. A future physical relocation of payment records needs a
separate idempotent ledger migration and reconciliation, not a login-time copy.
