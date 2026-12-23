# Firestore RBAC audit

## Current authorization model

- Application roles: `platform_admin`, `platform_support`, `organization_admin`,
  `organization_creator`, `organization_support`, `organization_learner`,
  `individual_creator`, and `individual_learner`.
- Server routes resolve those roles and organization membership before using the
  Firebase Admin SDK.
- Direct browser project writes are restricted to the authenticated UID stored
  in the canonical `creatorId` field.
- Organization membership in rules is resolved through the server-maintained
  `organizations/{orgId}/memberAccess/{uid}` document, not an `orgId` token claim.

## Client Firestore paths and queries

- `users/{uid}`: owner profile reads and constrained profile writes.
- `projects/{projectId}`: query by `creatorId == auth.uid`; owner CRUD.
- `lessonFolders/{folderId}`: query by `creatorId == auth.uid`; owner CRUD.
- `projectTemplates/{templateId}`: authenticated reads; server-only writes.
- `organizations/{orgId}` and nested `members`/`memberAccess`: membership-scoped
  reads; organization-owner administration; server-only membership index writes.
- Published learner sessions, attempts, certificates: learner/creator reads;
  server-only writes.

## Adversarial review

- Anonymous collection reads: denied.
- Cross-owner project read/write/delete: denied by `creatorId` equality.
- Ownership reassignment: denied because `creatorId` is immutable.
- Non-schema ownership or tenant fields: denied by strict project keys.
- Oversized top-level strings/lists: bounded by the project validator.
- Arbitrary project top-level fields: denied by `hasOnly`.
- Client template/admin writes: denied; these remain server-only.
- Self-issued privileged claims: no Firestore rule consumes a role claim.
- Forged tenant claims: organization access comes from server-maintained membership.

Nested interaction and transcript element shapes remain application-validated;
Firestore Rules can bound their list sizes but cannot conveniently validate every
polymorphic nested interaction without duplicating the full domain model.
