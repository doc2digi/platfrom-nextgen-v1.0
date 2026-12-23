import { AppScreen } from '../../../../../packages/legacy-shared/src/components/primitives/AppScreen';

export function EditorNotesScreen() {
  return (
    <AppScreen eyebrow="Editor" title="Notes" description="Notes become a lightweight mobile workspace for prompts, edits, and learning cues." testId="editor-notes-screen">
      <div className="list-card stack">
        <span className="chip">02:10 linked note</span>
        <h3>Clarify the transition from warm air rise to low-pressure zone.</h3>
      </div>
      <div className="panel stack">
        <textarea className="textarea" placeholder="Add a note tied to the current time" />
      </div>
    </AppScreen>
  );
}
