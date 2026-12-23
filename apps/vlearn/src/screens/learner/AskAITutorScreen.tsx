import { AppScreen } from '../../../../../packages/legacy-shared/src/components/primitives/AppScreen';

export function AskAITutorScreen() {
  return (
    <AppScreen eyebrow="Ask AI Tutor" title="Ask about the lesson context." description="Ask questions about the lesson content covered so far. The tutor will not answer unrelated questions or use information outside this lesson context." testId="ask-ai-tutor-screen">
      <div className="panel stack">
        <div className="chip">Context through 03:41</div>
        <textarea className="textarea" placeholder="Ask anything about the lesson so far" />
        <button className="primary-btn" type="button">Ask AI</button>
      </div>
    </AppScreen>
  );
}
