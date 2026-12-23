# Learner folders

Individual and organization learners can organize their received lessons into private folders on the lesson-library screen. They can create, rename, delete, and filter folders, move lessons between folders, and return lessons to Unfiled.

Folder metadata is saved in `learnerLibraryFolders/{authenticatedUid}` through authenticated server routes (`GET` and `POST /api/learner-folders`). The server derives identity and learner role from verified account access and ignores any client-supplied owner. Direct browser access to this collection is denied by the existing Firestore rules. No additional indexes are needed.

Each learner's folder names and lesson-to-folder mapping live in a single document. Mutations use transactions to prevent concurrent edits from overwriting one another. Names are trimmed, unique ignoring case, and limited to 60 characters; accounts support 100 folders and 2,000 organized lessons.

These are presentation preferences. They never grant lesson access, change assignments or invitations, or modify shared lesson content. The library continues to enforce access independently. Deleting a folder removes its mappings and returns lessons to Unfiled without deleting lessons or progress.
