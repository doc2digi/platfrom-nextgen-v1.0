# Database reset guide

Use this guide when resetting VLearn development data for a fresh start.

## Target project and database

- Firebase project: `vidinteract` (the repository's `staging` alias).
- Firestore database: `(default)`.
- Run commands from the repository root in PowerShell.

**This is the real cloud database. Running the app on `localhost:3000` does not make its Firebase data local.** Confirm the project before deleting anything. Export or back up any data you need to preserve. Deleted documents cannot be recovered using this command.

## Delete all Firestore data

Stop the local application server first to prevent requests from recreating documents during the reset. Also stop any other applications or background jobs writing to this project.

Run:

```powershell
npx.cmd firebase-tools firestore:delete --all-collections --project vidinteract --database "(default)"
```

The CLI prompts for confirmation. Check that the prompt names the intended project and database before accepting. The command intentionally omits `--force` so that confirmation remains enabled.

If the CLI requires authentication, run `npx.cmd firebase-tools login`, then repeat the delete command.

## What this command deletes

It deletes all Firestore collections, documents, and subcollections in the selected database, including:

- Account profiles, organizations, memberships, and invitations.
- Projects and published lesson deployment records.
- Lesson assignments, enrollments, saved progress, notes, and interaction records.
- Assessment attempts, issued certificate records, and lesson session locks.
- Billing, credit, entitlement, and administrative records stored in Firestore.

This is not limited to test learners or test lessons. It removes platform configuration and administrator profile records stored in Firestore too.

## What remains

The command does not delete:

- Firebase Authentication identities, provider connections, or custom claims.
- Cloud Storage files, such as uploaded media and thumbnails.
- Firestore security rules, indexes, or the database itself.
- Source code, environment variables, deployed applications, or secrets.
- Records held by external services, such as payment providers or email providers.

**Deleting Firestore alone is a data reset, not a complete account reset.** Existing Authentication users can retain organization IDs and roles in their custom claims even though their Firestore profiles and memberships have been deleted. Do not treat those identities as brand-new registrations after a Firestore-only reset.

If a completely fresh identity environment is required, separately remove the intended test accounts using **Firebase Console → Authentication → Users**, and remove unwanted uploaded files using **Firebase Console → Storage**. Carefully preserve any operator accounts or files that you still need. Those deletions are separate actions and are not performed by the command above.

## Clear browser state and restart

1. Sign out of VLearn, if possible, before clearing its data.
2. Close other VLearn tabs to prevent them from retaining old account or lesson state.
3. In Chrome, open Developer Tools for `http://localhost:3000`.
4. Under **Application → Storage**, clear site data for this origin, including local storage, session storage, cookies, and IndexedDB. This removes saved Firebase sign-in state and lesson session IDs. This also removes locally stored browser data, so preserve anything needed first.
5. Restart the local application server using your normal development command.
6. Open the app again and sign in or register according to whether you retained Authentication identities.
7. Recreate any required platform configuration, organizations, projects, and published lessons through the application's supported setup flows. Deleting data does not automatically seed the database.

Old invitation links, lesson links, and certificate links will no longer resolve if their Firestore records were deleted. Create new invitations and publish new lessons after the reset.

## Quick reference

```powershell
# Delete Firestore data in the explicitly named cloud project.
# Review and accept the CLI confirmation only if this is the intended target.
npx.cmd firebase-tools firestore:delete --all-collections --project vidinteract --database "(default)"
```

Then separately handle retained Authentication accounts and Storage files as needed, clear browser site data, and restart the app.
