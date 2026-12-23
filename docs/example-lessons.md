# Example lessons

Platform admins manage **Creator examples** and **Learner examples** from Example lessons. Add a platform-admin-authored lesson using its project actions, then choose its example set. Learner examples require a published platform-admin-owned version. Existing catalog entries without an audience remain creator examples.

New account profiles opt in with `exampleLessonsProvisioning: pending`. After onboarding or invitation acceptance establishes the role, the first authenticated library load provisions that role's set in one transaction. Organization admins receive creator examples; support and platform staff accounts are excluded. Existing accounts are not backfilled.

Creator examples become independent editable projects owned by the account. Learner examples become private immutable publication copies with a direct assignment to that learner. Their progress uses normal learner sessions, and examples do not consume publisher lesson or learner quotas. Copies are hidden from publisher publication lists.

The transaction writes a completion marker and deterministic copy IDs, preventing duplicate copies on retries or concurrent library requests. Deleting a copy does not recreate it. Catalog edits or removal affect future accounts, leaving existing copies intact. The provisioning transaction supports up to 200 examples per role.

Internal `projectTemplates` collection names and `/templates` API routes remain compatible; visible product wording is Example lessons. Deploy the application code to enable provisioning. No existing-account migration is performed. Admins must curate the learner set before it can be copied to new learners.
