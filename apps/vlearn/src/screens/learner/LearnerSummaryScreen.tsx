import { AppScreen } from '../../../../../packages/legacy-shared/src/components/primitives/AppScreen';

export function LearnerSummaryScreen() {
  return (
    <AppScreen eyebrow="Summary" title="Close the session with a clear next move." description="Scores, retry options, and confidence cues should fit in one thumb scroll." testId="learner-summary-screen">
      <div className="grid grid--two">
        <div className="metric"><strong>5 / 6</strong><span className="muted">Correct</span></div>
        <div className="metric"><strong>84%</strong><span className="muted">Confidence</span></div>
      </div>
      <div className="panel stack">
        <button className="primary-btn" type="button">Retry missed checkpoint</button>
      </div>
    </AppScreen>
  );
}
