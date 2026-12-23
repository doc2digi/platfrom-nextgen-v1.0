import { AppScreen } from '../../../../../packages/legacy-shared/src/components/primitives/AppScreen';
import { VideoPlayerShell } from '../../components/player/VideoPlayerShell';

export function EditorTimelineScreen() {
  return (
    <AppScreen eyebrow="Editor" title="Timeline" description="Place chapters, notes, and checkpoints with large touch targets and clear current-time feedback." testId="editor-timeline-screen">
      <VideoPlayerShell label="Editor timeline player" />
      <div className="panel stack">
        <div className="metric"><strong>00:18</strong><span className="muted">Suggested marker insertion point</span></div>
        <button className="primary-btn" type="button">Add marker at current time</button>
      </div>
    </AppScreen>
  );
}
