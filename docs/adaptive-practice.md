# Adaptive practice and concept mastery

In the checkpoint editor, multiple-choice, true/false and fill-in-the-blank questions now include **Practice personalization**. Add up to five consistent concept tags and choose **beginner**, **intermediate** or **advanced** difficulty.

Enable **adaptive practice** to make the checkpoint ungraded and author follow-up questions. Each follow-up is a multiple-choice question with one correct answer, a matching concept tag, a difficulty level, and optional hint and explanation. Add questions at every level, including additional questions at the starting level for confirmation. Invalid or empty questions cannot be saved or published. Up to twelve follow-ups may be authored; at most three are offered in one learner checkpoint.

## Branching rules

- An incorrect first answer or a hint used before answering selects an unused question one difficulty level lower, if available.
- Two consecutive correct first answers without hints select an unused question one level higher, if available.
- Otherwise, another question at the current level is selected.
- Branches stay within the current concept and use only creator-authored questions. If no question matches, practice ends. Learners can skip optional follow-ups and continue the lesson.

Retrying a question helps learning but does not replace its recorded first answer. A hint opened after answering does not retroactively change that answer's independence. The original checkpoint completes once, after practice or when the learner continues. Optional follow-ups do not add assessment points or extra mandatory timeline checkpoints.

## Mastery dashboard

Learners open **Concept mastery** from workspace navigation at `/app/mastery`. Tagged supported questions contribute even with adaptive branching disabled. The dashboard displays first-answer accuracy, hint usage, independent advanced answers and recommendations.

Mastery is a practice estimate: at least five answers, 80% correct without hints, and at least one correct advanced answer. Otherwise progress is developing, or needs practice when fewer than half the answers are independently correct. These thresholds are initial rules, not calibrated certification standards.

Existing authenticated lesson-session evidence stores the bounded answer trace. The server reads only the current learner's sessions in their current account scope, grades answers against the immutable published question payload, validates the authored branch path, and deduplicates each project's checkpoint across repeated sessions/publications. The latest completion replaces earlier evidence rather than increasing its count. Concepts from different creators are kept separate to avoid conflating unrelated topics with the same tag. The dashboard recomputes from saved practice; there is no new database collection or client-write permission.

Editor previews, guest-only/local practice, untagged historical questions, and math/coding/AI checks do not contribute saved mastery in this version. Save and republish lessons to expose new tags and adaptive banks to learners. An unfinished adaptive checkpoint is not saved until completion; refreshing before continuing loses that in-progress branch.

## Certification gate

Certification remains fixed and uses existing scoring. Adaptive practice is excluded from lesson scoring. Follow-up banks are practice-only. Before enabling adaptive certification, validate question difficulty using learner outcome data, confirm coverage of every assessed concept, compare pass rates and score reliability across question paths, and review accessibility and subgroup fairness. No certification adaptation is enabled by this change.
# AI Auto generation

AI Auto includes an enabled-by-default Adaptive practice personalization option. For multiple-choice, true/false and fill-in-the-blank checkpoints it generates one concept tag, the selected starting difficulty, and six transcript-grounded multiple-choice follow-ups (two per level) with hints and explanations. Generated adaptive practice is ungraded. Invalid banks trigger the worker's bounded retries instead of being saved. Creators should review the generated content and difficulty before publishing. Turning the option off retains ordinary generation; certification generation is unchanged. Existing lessons and already queued jobs are not modified.

