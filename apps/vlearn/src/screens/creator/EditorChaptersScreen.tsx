import { AppScreen } from '../../../../../packages/legacy-shared/src/components/primitives/AppScreen';

export function EditorChaptersScreen() {
  return (
    <AppScreen eyebrow="Editor" title="Chapters" description="Chapter management should feel like a playlist, not a cramped sidebar." testId="editor-chapters-screen">
      <div className="stack">
        {['Intro', 'Wind belts', 'Pressure systems', 'Review'].map((chapter, index) => (
          <div className="list-card row row--between" key={chapter}>
            <div>
              <h3>{chapter}</h3>
              <p className="muted">0{index + 1}:20</p>
            </div>
            <button className="ghost-btn" style={{ width: 'auto' }} type="button">Jump</button>
          </div>
        ))}
      </div>
    </AppScreen>
  );
}
