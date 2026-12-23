# Updating Firestore rules and indexes

This project uses Firebase project `vidinteract`. Its `firebase.json` points to:

- `firestore.rules` for client access permissions.
- `firestore.indexes.json` for indexes and field index exemptions.

Run the commands below from the project root. The `.cmd` suffix works in Windows PowerShell when execution policy blocks npm's PowerShell scripts.

## 1. Update the files

Edit `firestore.rules` to change access permissions. Edit `firestore.indexes.json` to add or update indexes and exemptions.

For async AI generation, keep `aiGenerationJobs/{jobId}` and its `chunks` subcollection server-only. The frontend reads progress through the authenticated API, so no additional client access rules are required. The worker uses the existing Firebase Admin SDK.

The generation payload index exemptions are already included in `firestore.indexes.json` for:

- `aiGenerationJobs`: `input`, `timelineMap`, `assessmentPlan`, `result`.
- `chunks`: `transcript`, `interactions`, `bookmarks`, `objectives`, `questions`, `evidence`.

Keep the source files up to date when making changes through Firebase Console, since subsequent CLI deployments use these files.

## 2. Test the rules

```powershell
npm.cmd run test:rules
```

This runs the project's Firestore security rule tests against an emulator.

## 3. Deploy

If the Firebase CLI is not signed in, authenticate first:

```powershell
npx.cmd firebase-tools login
```

Deploy both rules and indexes:

```powershell
npx.cmd firebase-tools deploy --only firestore --project vidinteract
```

To deploy only rules:

```powershell
npx.cmd firebase-tools deploy --only firestore:rules --project vidinteract
```

To deploy only indexes:

```powershell
npx.cmd firebase-tools deploy --only firestore:indexes --project vidinteract
```

The explicit project flag targets `vidinteract`. Use a different project ID if deploying to another environment.

## 4. Verify

Open [Firebase Console for vidinteract](https://console.firebase.google.com/project/vidinteract/firestore).

1. Under **Firestore Database → Rules**, confirm the latest rules were published.
2. Under **Indexes**, check composite indexes and single-field exemptions.
3. Wait for any new indexes to finish building before testing queries that require them.
4. Verify that a project owner can start generation and poll their job status, while another user cannot access that job through the API.

Deploying Firestore configuration does not deploy the Netlify API or workers. See [Async interaction generation](async-interaction-generation.md) for the worker setup and job schema.

## References

- [Firebase CLI deployment targets](https://firebase.google.com/docs/cli#deploy_specific_targets)
- [Managing Firestore indexes](https://firebase.google.com/docs/firestore/query-data/indexing)
- [Managing and deploying security rules](https://firebase.google.com/docs/rules/manage-deploy)
