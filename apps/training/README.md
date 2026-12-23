# CogverseAI Industry Lab

New npm workspace in the existing CogverseAI platform, not a nested repository. Apply the overlay from repository root. No credentials are included.

## Local development
Run `npm run dev:training` from the repository root and open http://localhost:5176/.
Vite serves the training API on the same port. Copy `apps/training/.env.example` to
`apps/training/.env.local` and set `FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON` to the
service-account JSON for the configured Firebase project. Use one line for the JSON and
restart Vite after changing the file. These credentials stay on the server. The API
uses the configured project's named `training` database.

## Deployment
1. Commit the overlay to a feature branch; run `npm install` (refresh lockfile if needed), `npm run test -w @cogverse/training`, `npm run build -w @cogverse/training`, and existing Auth/Website builds and tests.
2. No central Auth deployment is required. Enable Google and Email/Password plus Email link (passwordless) providers in Firebase Authentication. Add training.cogverseai.com to Authorized domains and https://training.cogverseai.com/__/auth/handler to the Google OAuth client's authorized redirect URIs where required. The Netlify proxy mirrors Academy's Firebase handler. Email links return to /workspace; cross-device users must re-enter their email. For local testing use the configured Firebase authDomain and authorize localhost explicitly. Verify Firebase email templates and quotas before launch.
3. Create a separate Netlify site from the same repository, root base, package directory `apps/training`, using `apps/training/netlify.toml` (verify effective build settings in Netlify). Set custom domain `training.cogverseai.com` and DNS/TLS. Configure `FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON` server-side, same Firebase project as the training frontend. Set `TRAINING_ADMIN_UIDS` to comma-separated verified Firebase UIDs, or provision `role: admin` in the named database trainingUsers document using trusted Admin tooling. No public admin registration. Never use a VITE_ variable for credentials. Remove access by clearing the local role and allowlist.
4. Set TRAINING_FIRESTORE_DATABASE_ID=training. Deploy only the named database rules: `firebase deploy --only firestore:training`. All collections are server-only; the API refuses any other database ID.
5. Deploy corporate Website after training is reachable. Its internship page links to the training catalog. Actual listings are managed at `/admin` on training, not hardcoded on the corporate website.

## First cohort workflow
Sign in at `/admin` using direct Firebase sign-in. Create a draft program; publish only after confirming fee, dates, mentoring capacity and terms. Create cohort with product brief, sandbox GitHub repository, learning resource link and mentor schedule. Create tasks for lifecycle stages. Applicants sign in, submit profile and portfolio link, and track status. Admin shortlists/accepts/rejects, verifies fee or scholarship offline, assigns cohort/team/role, and enrolls. Learners submit HTTPS evidence links and notes. Admin reviews with score and feedback. Approved evidence is locked. The workspace shows approved task progress.

## Suggested initial draft listings (not automatically published)
- AI Product Engineering Foundations — student, 8 weeks, proposed ₹4,999, 20 seats. Build a VLearn assessment feature or Python Lab feedback module. Outcomes: requirements, design, implementation, testing, demo and portfolio.
- AI Product Engineering Accelerator — professional, 8 weeks, proposed ₹19,999, 10 seats. Design an Academy adaptive learning assistant with context orchestration, retrieval evaluation, cost controls and deployment. Outcomes: architecture decisions, working sandbox MVP and reviewed evidence.
- AI Research Intern — fee-free, selective, only publish when actual positions exist.

## Boundaries and follow-up
MVP includes manual enrollment and payment confirmation, not Razorpay, automated emails, certificate issuance, GitHub API sync, separate mentor role, full project management, or live meetings. Admin handles mentor review. No production credentials or student personal data should be shared in sandbox projects. Portfolio links should contain only material participants are authorized to share. Before launch add retention/deletion workflows, program terms/refund policy, abuse controls, paginated admin lists (currently capped at 500 per query), transactional audit logging, and emulator/browser integration tests. Training does not use the central account broker or billing registry. Sign-out clears the training browser session only. Firebase identities are shared at project level, but sessions and training records are separate. Verified email-link tokens use the password provider identifier; the API accepts verified Firebase identities rather than rejecting that identifier. Training-specific account suspension is checked on every authenticated request; other product profiles and custom claims are not consulted.

## Verification
Policy tests cover fee-free internship constraint, deadlines, publication status, admin authorization and input validation. Full dependency install/build, Firebase emulator and production direct-auth verification require the original environment and credentials. Do not treat this overlay as production-certified.

## Independent Training data
All business data and trainingUsers profiles live in the named training database. First verified login creates a participant profile; users can edit only name, audience, background and portfolio. Administrators can suspend/reactivate participants from Users. Bootstrap admins via TRAINING_ADMIN_UIDS; local admin roles may be provisioned offline only. Shared Firebase identity disablement/revocation still affects all products. Existing records in other databases are not automatically migrated. If you already have live Training records, back up and explicitly migrate the seven training collections before switching; do not copy the shared users collection. Review existing default rules before applying the overlay.
