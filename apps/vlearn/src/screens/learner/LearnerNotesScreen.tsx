import { AppScreen } from '../../../../../packages/legacy-shared/src/components/primitives/AppScreen';

export function LearnerNotesScreen() {
  return (
    <AppScreen eyebrow="Learner Notes" title="Capture takeaways while the lesson is still fresh." description="Notes stay timestamped so review can jump back into the exact concept." testId="learner-notes-screen">
      <div className="list-card stack">
        <span className="chip">03:10 note</span>
        <p>Trade winds depend on air moving from high to low pressure.</p>
      </div>
      <textarea className="textarea" placeholder="Write a new study note" />
    </AppScreen>
  );
}
