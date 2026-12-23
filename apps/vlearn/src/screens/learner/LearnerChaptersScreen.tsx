import { AppScreen } from '../../../../../packages/legacy-shared/src/components/primitives/AppScreen';

export function LearnerChaptersScreen() {
  return (
    <AppScreen eyebrow="Chapters" title="Jump to the right concept quickly." description="Chapter navigation should feel immediate during revision sessions." testId="learner-chapters-screen">
      <div className="stack">
        {['Intro', 'Pressure', 'Wind belts', 'Review'].map((chapter) => (
          <div className="list-card row row--between" key={chapter}>
            <div>
              <h3>{chapter}</h3>
              <p className="muted">Tap to seek</p>
            </div>
            <button className="secondary-btn" style={{ width: 'auto', padding: '10px 14px' }} type="button">Open</button>
          </div>
        ))}
      </div>
    </AppScreen>
  );
}
