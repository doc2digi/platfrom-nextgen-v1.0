# Adaptive video branching

Open a multiple-choice, True/False, Fill Blank, or Confidence + Answer interaction in the manual editor. Enable **Adaptive Video Branching**, then add answer paths.

Each path connects an answer condition to one of these actions:

- Continue the main lesson.
- Jump forward to a video time or chapter marker.
- Play a review clip, optionally present a separate retry question, then return to the main lesson.

Answer-specific paths take priority over correct/incorrect paths. Unmatched answers continue the lesson. For questions with multiple correct selections, use correct/incorrect paths.

For a review path, set the clip start and end, select an existing retry question if desired, and choose a return time after the source checkpoint. The clip plays before the source completion is recorded. Review seeking stays inside the already reviewed part of the clip. A retry is presented once; after its feedback and Continue action, the learner returns to the lesson regardless of the retry outcome. Existing completion/pass-score settings still apply.

Retry questions belong to their selected path and do not trigger automatically on the main timeline. Unselected retries are excluded from required-checkpoint counts and scoring. The shared completion engine derives the selected route from the saved answer and authored answer key, including on the server; it does not accept a client-supplied route ID or correctness flag as routing authority.

A correct retry satisfies the source checkpoint's concept for scoring, using the retry's actual answer key. Retries do not add separate score weight or double penalties. Incorrect retries retain the source score, so configured pass-score requirements still apply. Saved progress restores an unfinished retry; an interrupted review restarts its required source checkpoint.

Use **Required on the learner’s assigned path** to distinguish required checkpoints from optional content. Forward jumps and return points cannot skip required main-path checkpoints. Optional content can be skipped. Authored navigation uses the existing timeline-unlock model for watch progress; it does not require watching every alternative branch.

The visual path cards support chapter destinations and answer simulation. Validation runs while editing, when saving, in manifest construction, and at the deployment endpoint. It rejects invalid/out-of-range times, missing or inactive retry questions, duplicate answer conditions, backward unbounded jumps, skipped required checkpoints, and nested branching on retry questions. Nested retries and adaptive follow-up banks on a video-branching source are intentionally disallowed to keep each review path bounded.

Existing simple correct/incorrect timestamp jumps remain available when modern video branching is disabled. Existing published versions keep their saved behavior; save and republish to deliver new routes to learners.
