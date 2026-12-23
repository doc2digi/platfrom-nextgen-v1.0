Lesson export/import

Allowed: platform admin, organization admin, organization creator, individual creator.
Denied: learner, guest, support roles.

Platform admins can export across the platform. Organization admins can export lessons in their organization. Creators can export their own lessons in their current account scope. Import creates a new lesson owned by the importing user, within their organization when applicable. File metadata cannot choose an owner or organization.

Use Import lesson and Export lesson on the Publish & export screen. Export lesson uses the selected editable lesson. Published lesson export reads the current editable source; it does not reproduce the frozen published version. If the editable source has been deleted, export reports that it is unavailable.

Files use the vlearn-lesson format, version 1. Imports preserve lesson content, interactions, study materials, and assessment configuration. Ownership, folder/template metadata, assignments, learner activity, and publication state are excluded. Media files are not embedded: source links must remain accessible to the destination account. Import does not publish or assign the lesson automatically. Content is limited to 900 KB to stay below Firestore document limits.

Open library is learner-facing wording for lessons available without an individual assignment or invitation. It does not confer authoring or export/import permissions.
