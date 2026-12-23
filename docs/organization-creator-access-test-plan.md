# Organization Creator Access Test Plan

## Automated permission-contract tests

- An organization creator resolves to `organization_creator`.
- The resolved access contains the verified organization ID.
- A creator can create, edit, publish, and delete lessons.
- A creator can invite learners and view scoped analytics.
- A creator can use learner mode and learner support tools.
- A creator cannot manage organization settings, platform settings, or billing.
- An organization learner cannot create, edit, publish, invite, or view analytics.
- Organization support cannot create, edit, publish, or invite.

## API security integration cases

Each case must use a real Firebase-authenticated test identity and seeded Firestore fixtures.

| Case | Expected result |
| --- | --- |
| Active creator requests `/api/org/active` for own organization | 200 and organization returned |
| Creator requests another organization by `orgId` | 403 |
| Creator requests an archived organization | 403 or 404, with no organization data |
| User with no active membership requests `/api/org/active` | 404 |
| Creator lists own organization members | 200 |
| Creator lists another organization members | 403 |
| Creator invites a learner | 200 and invited member has `role=learner` |
| Creator invites an admin, creator, or support member | 403 |
| Creator requests analytics for own organization | 200; every session has matching `orgId` |
| Creator requests analytics containing another organization’s session | response excludes that session |
| Creator submits a forged `orgId` in learner/session payload | server ignores or rejects the forged scope |
| Archived organization attempts a creator operation | 403 |

## Production gate

The capability is ready only when the permission-contract tests pass and all API security cases pass against Firebase emulators or a dedicated test project. The API tests must also verify that authorization is enforced without relying on UI-hidden buttons.
