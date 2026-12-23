# Lesson section summaries and extra resources

In the creator editor, use **Summaries** to add a section title, start time,
end time, and summary. Use **Resources** to add a title, time range, external
HTTP/HTTPS link, and optional description. Times accept `MM:SS`, `HH:MM:SS`,
or seconds; the end must be after the start and within the lesson duration.

Saved entries can be edited or deleted. Learner settings control whether each
panel is visible. Changes appear on learner links after publishing a new version;
the creator's learner preview shows current draft content.

## AI setup and planned summaries

**Generate Interaction** offers AI generation or manual creation. The existing
`/edit/ai/setup` link opens this tab. AI setup appears after choosing AI generation.
Generation finishes by returning to **Show Interaction**.

Primary tabs: Generate Interaction, Show Interaction, Lesson Assessment, AI Q&A,
Lesson Summary, Notes. Captions, Extra Resources, and Chapters are in **Lesson tools**.
**AI Q&A** contains only learner chatbot settings.

Learner AI chat uses the existing lesson-context prompt and the transcript
watched so far. The toggle also appears in Learner settings; publication saves
the setting into the lesson snapshot.

AI section summary generation is deferred. The planned creator-triggered action
will use one four-minute timestamped transcript window per call and generate a
short section recap for creator review. It will use the saved transcript rather
than importing interaction-job excerpts as summaries. Manual section summaries
and the editable lesson overview are available now.

## Learner experience

**Section summaries** and **Extra resources** appear alongside Chapters,
Captions, and Notes below the video. Entries are sorted by start time, show
their full time range, and highlight while that section is playing. **Jump to
section** uses the existing player seek restrictions. Resource links open in
a new tab without covering the YouTube player.

## Persistence

The existing project document stores:

```text
projects/{projectId}.publishing.studyMaterials
  sectionSummaries[]: { id, title, startTime, endTime, summary }
  resources[]: { id, kind: "link", title, startTime, endTime, url, description? }

projects/{projectId}.publishing.learnerExperience
  showSummaries?: boolean  (defaults to true)
  showResources?: boolean  (defaults to true)
```

The normal publication snapshot includes these fields. No additional collection,
Firestore rule change, or index is needed. Existing projects without these fields
show empty panels and continue to work.

## Future file attachments

The resource type also reserves `kind: "file"` with `storagePath`, `fileName`,
and optional `mimeType` and `sizeBytes`. Upload and download functionality is
not implemented. Add authenticated upload handling, storage rules, and authorized
downloads before exposing file resources; do not store permanent private-file
download tokens in public lesson snapshots.
