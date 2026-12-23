# P01 Foundation boundaries

Status: implementation ready for review. P02 remains gated on this review.

## Contract review

`packages/contracts` remains pure TypeScript with no React, Firebase, DOM or network dependency. Its existing asset reference, published asset and repository contracts are unchanged. P01 adds:

- `WorkspaceAuthorizationPort` for permission checks scoped to a user and workspace. Its server adapter must resolve verified global identity to workspace membership and deny access when membership or authorization is absent.
- `AssetRevisionPort`, extending the existing read repository with atomic publication using `expectedRevision`. A successful publish appends and returns a new immutable revision; it cannot overwrite a published revision.
- `getWorkspacePublishedAsset`, which checks authorization before reading, requests the exact pinned revision, and rejects mismatched revisions, cross-workspace institution assets and private assets owned by another user. Platform-visible published assets remain shareable after authorization.

These are additive application ports and do not change Firestore documents, existing product schemas, collection names or authentication flows. No Firebase adapter or live data operation was added in P01.

## Tenant isolation coverage

The foundation checks cover an allowed same-workspace read, denied workspace access without a repository read, missing identity, invalid revision, a repository response from another workspace, a private asset owned by another user, and a repository response with the wrong pinned revision.

## Validation

- `npm run test:foundation`: passed, 18 assertions.
- Focused strict TypeScript check for `packages/contracts/index.ts` with `--skipLibCheck`: passed. The first check without `--skipLibCheck` reached an unrelated `@types/request` / `tough-cookie` declaration error in installed dependencies.

## Review gate

Review the port contracts and tenant boundary checks before P02. P02 can then consume these interfaces through adapters without introducing a second renderer or changing existing schemas.
