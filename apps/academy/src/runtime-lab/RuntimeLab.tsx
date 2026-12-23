import { useState } from 'react';
import type { LearningAsset, LearningMode, RuntimeEvent } from '../../../../packages/contracts/learningRuntime';
import { continuous } from '../../../../packages/runtimes/animation/src/continuous';
import { createLearningRegistry } from '../../../../packages/runtimes/learning/src/runtime/adapters';
import { RuntimeHost } from '../../../../packages/runtimes/learning/src/runtime/RuntimeHost';
import './runtimeLab.css';

const config = import.meta.env as ImportMetaEnv & { VITE_P02_VLEARN_URL?: string };
// The operator supplies a publication from an approved VLearn development environment.
const videoUrl = config.VITE_P02_VLEARN_URL ?? '';
const videoOrigins = new Set<string>();
try { if (videoUrl) videoOrigins.add(new URL(videoUrl).origin); } catch { /* Runtime displays a validation error. */ }
const registry = createLearningRegistry(videoOrigins);
const base = { revision: 1, schemaVersion: '1', resources: [], runtimeConfig: {} } as const;
const fixtures: LearningAsset[] = [
  { ...base, assetId:'lab-concept', title:'Concept explanation', kind:'course-block',
    description:'Explore a native Academy course page.', requiredCapabilities:['reset'],
    content:{ id:'page', kind:'page', schemaVersion:2, title:'From observation to explanation', description:'',
      blocks:[
        { id:'text', parentId:'page', kind:'rich-text', fields:{ title:'Observation', body:'A **pattern** can help you make a prediction. Compare the prediction with a new observation.' } },
        { id:'question', parentId:'page', kind:'concept-check', fields:{ title:'Check your understanding', question:'What should you compare a prediction with?', options:'A new observation\nThe title of your notes', answer:'1' } },
      ] } },
  { ...base, assetId:'lab-rag', title:'RAG animation', kind:'animation', schemaVersion:'2.1',
    description:'Walk through retrieval and generation on a persistent timeline.', content:continuous,
    requiredCapabilities:['play','seek','speed','restore'], completion:{kind:'adapter-completed'} },
  { ...base, assetId:'lab-area', title:'Slider simulation', kind:'simulation', description:'Change the width of a rectangle with height 3.',
    content:{ component:'rectangle-area', initial:2 }, requiredCapabilities:['parameter','restore'] },
  { ...base, assetId:'lab-python', title:'Python exercise', kind:'python', description:'Change the list, then run or trace the program.',
    content:{code:'numbers = [2, 4, 6]\nfor number in numbers:\n    print(number * 2)'},
    requiredCapabilities:['edit-code','run-code','restore'] },
  { ...base, assetId:'lab-video', title:'VLearn interactive video', kind:'video',
    description:'Uses a configured development publication with an embedded interaction.',
    content:{url:videoUrl}, requiredCapabilities:['play','pause','seek','restore'], completion:{kind:'adapter-completed'} },
  { ...base, assetId:'lab-mcq', title:'MCQ assessment', kind:'assessment', description:'Formative practice.',
    content:{prompt:'A rectangle is 4 units wide and 3 units high. What is its area?',
      options:['7 square units','12 square units','14 square units'],correct:1,feedback:'Multiply width by height.'},
    requiredCapabilities:['answer','restore'], completion:{kind:'adapter-completed'} },
];
const modes: Record<LearningMode, string> = {
  preview:'Author preview', independent:'Independent learning', 'follow-host':'Host controlled',
  experiment:'Independent experiment', review:'Review',
};

export default function RuntimeLab() {
  const [selected, setSelected] = useState(0);
  const [mode, setMode] = useState<LearningMode>('independent');
  const [events, setEvents] = useState<RuntimeEvent[]>([]);
  const asset = fixtures[selected];
  return <main className="runtime-lab">
    <h1>Runtime Test Lab</h1>
    <div className="runtime-lab-pickers">
      <label>Fixture <select value={selected} onChange={event => setSelected(Number(event.target.value))}>
        {fixtures.map((fixture, i) => <option key={fixture.assetId} value={i}>{fixture.title}</option>)}
      </select></label>
      <label>Mode <select value={mode} onChange={event => setMode(event.target.value as LearningMode)}>
        {Object.entries(modes).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
    </div>
    <RuntimeHost asset={asset} registry={registry} mode={mode}
      onEvent={event => setEvents(previous => [...previous.slice(-39), event])}
      inspector={(runtime, state) => <aside aria-label="Runtime state">
        <p>Adapter: {runtime.adapter} · {runtime.status}</p>
        <p>Capabilities: {runtime.capabilities.join(', ')}</p>
        <pre aria-label="Current state">{JSON.stringify(state ?? null, null, 2)}</pre>
      </aside>}/>
    <aside aria-label="Runtime inspector">
      <h2>Runtime inspector</h2>
      <p>{asset.assetId} · {asset.kind} · schema {asset.schemaVersion} · revision {asset.revision}</p>
      <p>Mode: {modes[mode]}</p>
      <details open><summary>Event history</summary><ol>
        {events.map((event, i) => <li key={i}><code>{JSON.stringify(event)}</code></li>)}
      </ol></details>
    </aside>
  </main>;
}
