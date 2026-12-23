import { AppScreen } from '../../../../../packages/legacy-shared/src/components/primitives/AppScreen';

export function LearnerTranscriptScreen() {
  return (
    <AppScreen eyebrow="Transcript" title="Read and seek without losing context." description="Lines stay short and touchable for mobile reading." testId="learner-transcript-screen">
      <div className="stack">
        {['Warm air rises at the equator.', 'Cool air sinks at thirty degrees.', 'Pressure zones shape global winds.'].map((line, index) => (
          <div className="list-card" key={line}>
            <strong>0{index}:2{index}</strong>
            <p className="muted">{line}</p>
          </div>
        ))}
      </div>
    </AppScreen>
  );
}
