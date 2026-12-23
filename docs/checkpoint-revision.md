# Checkpoint revision

Lesson activity opens checkpoint history in Revision view. Each checkpoint appears once, in video order, using its most recent completed event when available. Learners can read the question, answer choices, saved response, correct answer, and explanation without reopening the player. Event log retains the chronological view.

The interaction-events API enriches only the requested publication and authenticated learner's activity. Question content comes from the immutable published manifest, falling back to the published project snapshot. Current editable projects are never used. The server checks the learner's enrollment and current assignment, invitation, or library access before returning revision content.

Answer keys and explanations are returned only for completed checkpoints. Prediction reveals follow the published reveal policy and the learner's watched progress. Ungraded and open-ended checkpoints explicitly state when no single fixed answer exists. Earlier attempts without a saved response do not invent an answer. Separate certification questions and assessment answer keys are never included.

Responses are matched by learner, publication, session, checkpoint, and recorded time. Only text, boolean, and selected-option response fields are read for revision; coding and math workspaces are not downloaded. Questions unavailable in historical data retain an explicit unavailable state.
