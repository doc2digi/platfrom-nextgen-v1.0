import { useEffect, useId, useRef, useState } from 'react';
import { BookOpen, Boxes, CircleHelp, FileText, Image, Plus, Search, X } from 'lucide-react';
import { registry } from '../../../../packages/runtimes/learning/src/blockRegistry';
import { ACTIVITY_TYPES, type ActivityType } from '../../../../packages/runtimes/simulation/src/genericActivityModel';
import './contentPicker.css';

const categories = ['All', 'Reading', 'Media', 'Activities', 'Layout'] as const;
type Category = typeof categories[number];
const icons = { Reading: FileText, Media: Image, Activities: CircleHelp, Layout: Boxes };
const mediaKinds = new Set(['image', 'image-text', 'diagram', 'video']);
const descriptions: Record<string, string> = {
  'learning-asset': 'Insert an immutable published visual story or interactive simulation.',
  interactive: 'Run an existing interactive learning activity.',
  assessment: 'Create a written exam with marks, rubric feedback, and a revision queue.',
  button: 'Send learners to another lesson page or a website.',
  'rich-text': 'Write an explanation, worked example, or reading passage.',
  heading: 'Break the lesson into clearly titled sections.',
  image: 'Add an illustration with alternative text.',
  'image-text': 'Write a title and description beside a thumbnail.',
  'icon-text': 'Create a card with an icon, heading, and formatted text.',
  table: 'Compare information in editable rows and columns.',
  flashcard: 'Create a revision deck with tap-to-reveal answers.',
  diagram: 'Show a process, relationship, or concept visually.',
  video: 'Add a video with captions or a transcript.',
  callout: 'Highlight a misconception, tip, or important detail.',
  takeaway: 'Summarize the idea learners should remember.',
  'concept-check': 'Ask a quick question and give learners feedback.',
  prediction: 'Ask learners what they think will happen before revealing the answer.',
  'learning-activity': 'Set up a quiz, sequence, matching task, simulation, or scenario.',
  code: 'Show a code sample learners can read and discuss.',
  math: 'Write a mathematical expression with LaTeX.',
  columns: 'Arrange learning content side by side.',
  tabs: 'Let learners switch between related examples or explanations.',
  'ai-classifier': 'Explore how training examples affect a classifier.',
};
function group(kind: string): Exclude<Category, 'All'> {
  if (registry[kind].layout || kind === 'divider') return 'Layout';
  if (registry[kind].activity) return 'Activities';
  return mediaKinds.has(kind) ? 'Media' : 'Reading';
}
export type ActivitySetup = { type: ActivityType; title: string; goal: string };
function recommend(text: string): ActivityType {
  if (/experiment|simulate|dataset|training|classifier|accuracy|model/i.test(text)) return 'simulation';
  if (/order|sequence|cycle|steps|timeline/i.test(text)) return 'ordering';
  if (/match|connect|relationship/i.test(text)) return 'match';
  if (/missing|fill|complete|blank/i.test(text)) return 'missing';
  if (/debug|python|code|predict output/i.test(text)) return 'debug';
  if (/ethic|bias|privacy|decision|scenario/i.test(text)) return 'scenario';
  return 'mcq';
}

export function ContentPicker({ kinds, destination, close, insert }: {
  kinds: string[]; destination: string; close: () => void;
  insert: (kind: string, setup?: ActivitySetup) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Category>('All');
  const [selected, setSelected] = useState('');
  const [topic, setTopic] = useState('');
  const [goal, setGoal] = useState('');
  const [interaction, setInteraction] = useState<ActivityType | 'auto'>('auto');

  useEffect(() => {
    const previous = document.activeElement;
    const modal = dialog.current;
    if (modal && typeof modal.showModal === 'function') modal.showModal();
    else modal?.setAttribute('open', '');
    search.current?.focus();
    return () => {
      if (modal?.open && typeof modal.close === 'function') modal.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);
  const available = kinds.filter(kind => registry[kind]);
  const visible = available.filter(kind => {
    const searchable = [registry[kind].label, kind, group(kind), descriptions[kind]].join(' ').toLowerCase();
    return (category === 'All' || category === group(kind)) && query.trim().toLowerCase().split(/\s+/).every(word => searchable.includes(word));
  });
  const active = visible.includes(selected) ? selected : '';
  const ActivityIcon = active ? icons[group(active)] : BookOpen;
  const activity = active === 'learning-activity';
  const suggested = interaction === 'auto' ? recommend(topic + ' ' + goal) : interaction;
  const insertSelected = () => {
    if (active) insert(active, activity ? { title: topic.trim(), goal: goal.trim(), type: suggested } : undefined);
  };

  return <dialog ref={dialog} className="cv-content-picker" aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); close(); }}
    onClick={event => { if (event.target === event.currentTarget) close(); }}>
    <div className="cv-content-shell">
      <header className="cv-content-header">
        <div><h2 id={titleId}>Add content</h2><p>Insert into <strong>{destination}</strong></p></div>
        <button type="button" className="cv-content-icon-button" onClick={close} aria-label="Close content picker"><X size={20}/></button>
      </header>
      <div className="cv-content-workspace">
        <section className="cv-content-library" aria-label="Block library">
          <label className="cv-content-search"><Search size={17} aria-hidden="true"/>
            <input type="search" ref={search} aria-label="Search blocks" placeholder="Search blocks, activities, or layouts"
              value={query} onChange={event => setQuery(event.target.value)}/></label>
          <div className="cv-content-filters" aria-label="Filter blocks">
            {categories.filter(item => item === 'All' || available.some(kind => group(kind) === item)).map(item =>
              <button key={item} type="button" aria-pressed={item === category} onClick={() => setCategory(item)}>{item}</button>)}
          </div>
          <p className="cv-content-count" aria-live="polite">{visible.length} {visible.length === 1 ? 'block' : 'blocks'}</p>
          {visible.length ? <div className="cv-content-grid">{visible.map(kind => {
            const Icon = icons[group(kind)];
            return <button key={kind} type="button" className="cv-content-tile" aria-pressed={active === kind} onClick={() => setSelected(kind)}>
              <span className={'cv-content-tile-icon tone-' + group(kind).toLowerCase()}><Icon size={18}/></span>
              <strong>{registry[kind].label}</strong>
            </button>;
          })}</div> : <div className="cv-content-empty"><strong>No matching blocks</strong>
            <button type="button" onClick={() => { setQuery(''); setCategory('All'); search.current?.focus(); }}>Clear filters</button></div>}
        </section>
        <aside className="cv-content-detail" aria-label="Block details">
          <span className="cv-content-detail-icon"><ActivityIcon size={23}/></span>
          <h3>{active ? registry[active].label : 'Choose a block'}</h3>
          <p>{active ? descriptions[active] ?? 'Add this block to your lesson and edit its settings after inserting.' : 'Select a block to see what it adds to this lesson.'}</p>
          {activity && <div className="cv-content-setup">
            <label>Topic <span>(optional)</span><input maxLength={150} value={topic} onChange={event => setTopic(event.target.value)} placeholder="How AI learns"/></label>
            <label>Learning goal <span>(optional)</span><textarea maxLength={1200} rows={2} value={goal} onChange={event => setGoal(event.target.value)} placeholder="What should learners understand?"/></label>
            <label>Interaction type<select value={interaction} onChange={event => setInteraction(event.target.value as ActivityType | 'auto')}>
              <option value="auto">Recommend an interaction</option>
              {ACTIVITY_TYPES.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select></label>
            {interaction === 'auto' && <small>Suggested <strong>{ACTIVITY_TYPES.find(item => item.id === suggested)?.label}</strong></small>}
          </div>}
        </aside>
      </div>
      <footer className="cv-content-footer">
        <button type="button" onClick={close}>Cancel</button>
        <button type="button" className="cv-content-primary" disabled={!active} onClick={insertSelected}><Plus size={17}/>
          {activity ? 'Add activity draft' : 'Add block'}</button>
      </footer>
    </div>
  </dialog>;
}
