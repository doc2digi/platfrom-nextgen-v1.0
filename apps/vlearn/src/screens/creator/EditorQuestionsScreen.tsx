import { AppScreen } from '../../../../../packages/legacy-shared/src/components/primitives/AppScreen';

export function EditorQuestionsScreen() {
  return (
    <AppScreen eyebrow="Editor" title="Questions" description="Keep authoring focused with searchable question cards and one clear create action." testId="editor-questions-screen">
      <div className="panel stack">
        <input className="input" type="search" placeholder="Search questions" />
      </div>
      <div className="list-card stack">
        <span className="chip">00:45 Multiple choice</span>
        <h3>Why does pressure increase with altitude change in the example?</h3>
        <p className="muted">Required checkpoint with rewind on incorrect answer.</p>
      </div>
    </AppScreen>
  );
}
