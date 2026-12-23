import { CourseAssetBlock,CourseAssetFields,pinnedReference } from '../../../../apps/academy/src/interactive-studio/CourseAssetBlock';
import {CourseInteractionBlock,courseInteractionErrors} from '../../../../apps/academy/src/interactive/CourseInteractionRuntime';
import { useId, useState, type ReactNode } from 'react';
import { StudioMarkdown } from './StudioMarkdown';
import { IconTextBlock } from './IconTextBlock';
import { FlashcardBlock, flashcardTitle, readFlashcards, starterFlashcards } from './FlashcardBlock';
import { LearnerModuleHeader } from './LearnerModuleHeader';
import type { LearnerModuleContext } from './learnerModuleContext';
import { parseTable, starterTable, TableBlock } from './TableBlock';
import { PageButtonBlock, PageButtonFields, validatePageButton, type PageButtonNavigation } from './PageButtonBlock';
import { AnimatedText, supportsTextAnimation, TextAnimationSettings } from './textAnimation';
import { AssessmentFields } from './AssessmentFields';
import { WrittenAssessment } from './WrittenAssessment';
import { assessmentErrors, starterAssessment } from './writtenAssessmentModel';
import { LessonCover } from './PageAppearance';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import './imageTextRow.css';
import GenericActivity from '../../simulation/src/GenericActivity';
import {ACTIVITY_TYPES,activityFields,validateActivity,parseActivity} from '../../simulation/src/genericActivityModel';
import { id, isLayoutBlock, type Block, type CourseNode } from '../../../domain/src/course/courseModel';

type Field = [key: string, label: string, defaultValue?: string, multiline?: boolean];
type Definition = {
  label: string;
  fields: Field[];
  layout?: boolean;
  activity?: boolean;
  render: (block: Block, children: ReactNode[], navigation?: PageButtonNavigation) => ReactNode;
  validate?: (block: Block) => string[];
};
const title: Field = ['title', 'Title'];
const body: Field = ['body', 'Content', '', true];
const source: Field = ['url', 'HTTPS media URL'];
const alt: Field = ['alt', 'Alternative text'];
const text = (label: string): Definition => ({
  label, fields: [title, body], render: ({ fields }) => <><h3>{fields.title}</h3><p>{fields.body}</p></>,
  validate: block => block.fields.body?.trim() ? [] : ['Add content'],
});
export function safeUrl(value: string) {
  try { const url = new URL(value); return url.protocol === 'https:' ? url.href : undefined; }
  catch { return undefined; }
}
const media = (label: string): Definition => ({
  label, fields: [title, source, alt],
  render: ({ fields }) => safeUrl(fields.url) && <figure><img src={safeUrl(fields.url)} alt={fields.alt || ''}/><figcaption>{fields.title}</figcaption></figure>,
  validate: block => safeUrl(block.fields.url) ? [] : ['Enter a valid HTTPS image URL'],
});
function Choice({ block }: { block: Block }) {
  const name = useId();
  const [selected, setSelected] = useState(-1);
  const [checked, setChecked] = useState(false);
  const { fields } = block;
  return <><h3>{fields.title}</h3><p>{fields.body}</p><fieldset className="studio-choices">
    <legend>{fields.question}</legend>
    {fields.options?.split('\n').map((option, index) => <label key={index}><input type="radio" name={name}
      checked={selected === index} onChange={() => { setSelected(index); setChecked(false); }}/>{option}</label>)}
    <button disabled={selected < 0} onClick={() => setChecked(true)}>Check answer</button>
    {checked && <p role="status">{selected + 1 === Number(fields.answer) ? 'Correct' : 'Try again'}</p>}
  </fieldset>{fields.hint && <details><summary>Hint</summary>{fields.hint}</details>}</>;
}
const choice = (label: string): Definition => ({
  label, activity: true, fields: [title, body, ['question', 'Question'], ['options', 'Options (one per line)', '', true],
    ['answer', 'Correct option number', '1'], ['hint', 'Hint']],
  render: block => <Choice block={block}/>,
  validate: ({ fields }) => {
    const options = fields.options?.split('\n') ?? [];
    const answer = Number(fields.answer);
    return fields.question?.trim() && options.length >= 2 && options.every(option => option.trim()) &&
      Number.isInteger(answer) && answer >= 1 && answer <= options.length ? [] : ['Complete the question, options and correct answer'];
  },
});
const response = (label: string): Definition => ({
  ...text(label), activity: true,
  render: ({ fields }) => <><h3>{fields.title}</h3><label>{fields.body}<textarea aria-label="Your response" rows={4}/></label></>,
});
function Tabs({ children, labels }: { children: ReactNode[]; labels?: string[] }) {
  const [active, setActive] = useState(0);
  return <><div className="studio-actions">{children.map((_, index) => <button key={index}
    aria-pressed={active === index} onClick={() => setActive(index)}>{labels?.[index] || `Tab ${index + 1}`}</button>)}</div>{children[active]}</>;
}
const layout = (label: string, render: Definition['render']): Definition => ({ label, fields: [title], render });
const grid = (label: string, fallback: string): Definition => ({
  ...layout(label, ({ fields }, children) => <><h3>{fields.title}</h3><div className="studio-content-grid"
    style={{ gridTemplateColumns: 'repeat(' + (/^[1-4]$/.test(fields.columns) ? fields.columns : fallback) + ', minmax(0, 1fr))' }}>{children}</div></>),
  fields: [title, ['columns', 'Columns (1–4)', fallback]],
  validate: ({ fields }) => /^[1-4]$/.test(fields.columns) ? [] : ['Choose one to four columns'],
});
const definitions: Record<string, Definition> = {
  'tab-panel': layout('Tab panel', (_block, children) => <div className="cv-student-tab-panel">{children}</div>),
  'layout-row': { label: 'Layout row', fields: [], render: (_block, children) => <div className="cv-student-row">{children}</div> },
  'layout-cell': { label: 'Layout cell', fields: [['width', 'Width weight', '50']],
    render: (_block, children) => <div className="cv-student-cell">{children}</div> },
  section: layout('Section', ({ fields }, children) => <section><h3>{fields.title}</h3>{children}</section>),
  container: layout('Container', ({ fields }, children) => <div className="cv-student-container"><h3>{fields.title}</h3>{children}</div>),
  columns: grid('Columns', '2'),
  grid: grid('Grid', '3'),
  tabs: layout('Tabs', ({ fields }, children) => <div className="cv-student-tabs"><h3>{fields.title}</h3><Tabs>{children}</Tabs></div>),
  accordion: layout('Accordion', ({ fields }, children) => <details className="cv-student-accordion"><summary>{fields.title}</summary>{children}</details>),
  assessment: { label: 'Written assessment', activity: true,
    fields: [['title', 'Assessment title', 'Written assessment'], body, ['assessment', 'Assessment JSON', JSON.stringify(starterAssessment()), true]],
    render: (block, _children, navigation) => <WrittenAssessment block={block} address={navigation?.assessment}/>,
    validate: block => assessmentErrors(block.fields),
  },
  button: { label: 'Button', fields: [['title', 'Button label', 'Open page'], ['target', 'Link to', 'page'], ['pageId', 'Destination page'], ['url', 'Website URL']],
    render: (block, _children, navigation) => <PageButtonBlock block={block} navigation={navigation}/>,
    validate: validatePageButton },
  divider: { label: 'Divider', fields: [], render: () => <hr/> },
  flashcard: {
    label: 'Flashcards',
    activity: true,
    fields: [['title', 'Deck title', flashcardTitle], ['cards', 'Cards (JSON)', starterFlashcards, true]],
    render: ({ fields }) => <FlashcardBlock fields={fields}/>,
    validate: ({ fields }) => {
      const cards = readFlashcards(fields);
      return cards ? cards.flatMap(({ prompt, answer }, index) => [
        ...(!prompt.trim() ? ['Enter a prompt for card ' + (index + 1)] : []),
        ...(!answer.trim() ? ['Enter an answer for card ' + (index + 1)] : []),
      ]) : ['Enter a valid flashcard deck'];
    },
  },
  table: {
    label: 'Table',
    fields: [['cells', 'Table rows (JSON)', starterTable, true]],
    render: ({ fields }) => <TableBlock value={fields.cells}/>,
    validate: ({ fields }) => {
      const rows = parseTable(fields.cells);
      return !rows ? ['Enter a valid table'] : rows[0].some(cell => !cell.trim()) ? ['Give each table column a header'] : [];
    },
  },
  'rich-text': { ...text('Rich text'), fields: [title, ['body', 'Content (Markdown)', '', true]],
    render: ({ fields }) => <><h3>{fields.title}</h3><StudioMarkdown>{fields.body}</StudioMarkdown></> },
  heading: { label: 'Heading', fields: [title], render: ({ fields }) => <h2>{fields.title}</h2>,
    validate: ({ fields }) => fields.title?.trim() ? [] : ['Enter a heading'] },
  image: media('Image'),
  'icon-text': {
    label: 'Icon + text',
    fields: [title, ['subtitle', 'Subtitle'], body, ['icon', 'Icon', 'idea']],
    render: ({ fields }) => <IconTextBlock fields={fields}/>,
    validate: ({ fields }) => fields.title?.trim() ? [] : ['Enter a card heading'],
  },
  'image-text': {
    label: 'Image + text',
    fields: [title, body, source, alt],
    render: ({ fields }) => {
      const url = safeUrl(fields.url);
      return <div className="cv-image-text-row">
        {url && <img src={url} alt={fields.alt || ''} loading="lazy"/>}
        <div>{fields.title && <h3>{fields.title}</h3>}
          <StudioMarkdown>{fields.body}</StudioMarkdown></div>
      </div>;
    },
    validate: ({ fields }) => [
      ...(!safeUrl(fields.url) ? ['Enter a valid HTTPS image URL'] : []),
      ...(!fields.body?.trim() ? ['Add a description'] : []),
    ],
  },
  diagram: media('Diagram'),
  callout: text('Callout'),
  takeaway: text('Key takeaway'),
  fact: text('Did you know?'),
  video: { label: 'Video', fields: [title, source, ['captions', 'HTTPS captions URL'], ['body', 'Transcript', '', true]],
    render: ({ fields }) => <><h3>{fields.title}</h3>{safeUrl(fields.url) && <video controls preload="metadata"
      src={safeUrl(fields.url)}>{safeUrl(fields.captions) && <track kind="captions" src={safeUrl(fields.captions)} label="Captions"/>}</video>}
      {fields.body && <details><summary>Transcript</summary><p>{fields.body}</p></details>}</>,
    validate: ({ fields }) => safeUrl(fields.url) ? [] : ['Enter a valid HTTPS video URL'] },
  code: { ...text('Code'), fields: [title, ['language', 'Language', 'Plain text'], ['body', 'Source code', '', true]], activity: true, render: ({ fields }) => <>{fields.title && <h3>{fields.title}</h3>}<pre><code>{fields.body}</code></pre></> },
    math: { ...text('Mathematical expression'), fields: [title, ['body', 'LaTeX expression', '', true]],
    render: ({ fields }) => {
      try {
        return <span aria-label={fields.title} dangerouslySetInnerHTML={{ __html: katex.renderToString(fields.body, {
          trust: false, maxExpand: 100, maxSize: 15, output: 'htmlAndMathml',
        }) }}/>;
      } catch { return <code>{fields.body}</code>; }
    },
    validate: ({ fields }) => {
      if (!fields.body?.trim()) return ['Enter a LaTeX expression'];
      try { katex.renderToString(fields.body, { trust: false, maxExpand: 100, maxSize: 15 }); return []; }
      catch { return ['Correct the LaTeX expression']; }
    } },
  'concept-check': choice('Concept check'),
  prediction: choice('Prediction activity'),
  'explanation-response': response('Explanation response'),
  practice: choice('Practice question'),
  'learning-activity': { label: 'Interactive Learning Activity', activity: true, fields: [title, body, ['instructions','Student instructions','',true], ['maxAttempts','Maximum attempts (1–3)','3']], render: block => <GenericActivity block={block}/>, validate: ({fields})=>validateActivity(fields) },
  'learning-asset': { label:'Published learning asset', activity:true, fields:[title,['assetId','Asset ID'],['assetRevision','Pinned revision']], render:block=><CourseAssetBlock block={block}/>, validate:({fields})=>pinnedReference(fields)?[]:['Choose a published learning asset revision'] },
  interactive: { label: 'Interactive activity', activity: true, fields: [title, ['definition','Existing activity JSON','',true]], render: (block,_children,navigation) => <CourseInteractionBlock block={block} address={navigation?.assessment}/>, validate: courseInteractionErrors },
};
export const registry: Record<string, Definition> = Object.assign(Object.create(null),
  Object.fromEntries(Object.entries(definitions).map(([kind, definition]) => [kind, { ...definition, layout: isLayoutBlock(kind) }])));
export function newBlock(kind: string, parentId: string): Block {
  const definition = registry[kind];
  const now = Date.now();
  return { id: id(), kind, parentId, objectiveIds: [], schemaVersion: 2, createdAt: now, updatedAt: now,
    fields: kind === 'learning-activity' ? activityFields('mcq') : Object.fromEntries(definition.fields.map(([key, , value]) => [key, value ?? (key === 'title' ? definition.label : '')])) };
}
function GenericActivityEditor({block,change}:{block:Block;change:(b:Block)=>void}){
 const config=parseActivity(block.fields);
 const [advanced,setAdvanced]=useState(false);
 const setField=(key:string,value:string)=>change({...block,updatedAt:Date.now(),fields:{...block.fields,[key]:value,approvalStatus:'draft'}});
 const setConfig=(next:unknown)=>setField('activityConfig',JSON.stringify(next,null,2));
 const errors=validateActivity(block.fields);
 return <div className="cv-generic-editor"><strong>Interactive Activity Builder</strong><p>Choose an interaction. Edit the task, review it in Student Preview, then approve.</p>
 <label>Activity type<select value={config?.type||'mcq'} onChange={e=>{const type=e.target.value as typeof ACTIVITY_TYPES[number]['id'];change({...block,updatedAt:Date.now(),fields:{...block.fields,...activityFields(type)}})}}>{ACTIVITY_TYPES.map(t=><option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
 <label>Title<input value={block.fields.title||''} onChange={e=>setField('title',e.target.value)}/></label>
 <label>Learning objective<textarea rows={2} value={block.fields.body||''} onChange={e=>setField('body',e.target.value)}/></label>
 <label>Student instructions<textarea rows={2} value={block.fields.instructions||''} onChange={e=>setField('instructions',e.target.value)}/></label>
 <label>Question or challenge<textarea rows={3} value={config?.question||''} onChange={e=>config&&setConfig({...config,question:e.target.value})}/></label>
 {config?.choices&&<label>Choices (one per line)<textarea rows={4} value={config.choices.join('\n')} onChange={e=>setConfig({...config,choices:e.target.value.split('\n')})}/></label>}
 {config?.choices&&<label>Correct choice (1-based)<input type="number" min={1} max={config.choices.length} value={(config.correct??0)+1} onChange={e=>setConfig({...config,correct:Number(e.target.value)-1})}/></label>}
 {config?.answer!==undefined&&<label>Expected answer<input value={config.answer} onChange={e=>setConfig({...config,answer:e.target.value})}/></label>}
 {config?.pairs&&<label>Matching pairs (left | right, one per line)<textarea rows={5} value={config.pairs.map(p=>p.left+' | '+p.right).join('\n')} onChange={e=>setConfig({...config,pairs:e.target.value.split('\n').filter(Boolean).map(line=>{const [left,...right]=line.split('|');return {left:left.trim(),right:right.join('|').trim()}})})}/></label>}
 {config?.steps&&<label>Correct order (one step per line)<textarea rows={5} value={config.steps.join('\n')} onChange={e=>setConfig({...config,steps:e.target.value.split('\n').filter(Boolean)})}/></label>}
 {config&&<><label>Hints (one per line)<textarea rows={3} value={config.hints.join('\n')} onChange={e=>setConfig({...config,hints:e.target.value.split('\n')})}/></label><label>Explanation<textarea rows={3} value={config.explanation} onChange={e=>setConfig({...config,explanation:e.target.value})}/></label></>}
 <label>Maximum attempts<select value={block.fields.maxAttempts||'3'} onChange={e=>setField('maxAttempts',e.target.value)}>{['1','2','3'].map(n=><option key={n}>{n}</option>)}</select></label>
 <label><input type="checkbox" checked={block.fields.progressiveHints!=='false'} onChange={e=>setField('progressiveHints',String(e.target.checked))}/> Progressive hints</label>
 <button type="button" onClick={()=>setAdvanced(v=>!v)}>{advanced?'Hide':'Show'} advanced configuration</button>
 {advanced&&<label>Activity JSON<textarea rows={12} spellCheck={false} value={block.fields.activityConfig||''} onChange={e=>setField('activityConfig',e.target.value)}/></label>}
 <div className="cv-activity-approval"><strong>Status: {block.fields.approvalStatus==='approved'?'Approved':'Draft'}</strong>{errors.map(e=><p role="alert" key={e}>⚠ {e}</p>)}<button type="button" disabled={!!errors.length||block.fields.approvalStatus==='approved'} onClick={()=>change({...block,updatedAt:Date.now(),fields:{...block.fields,approvalStatus:'approved'}})}>Approve activity</button></div>
 <small>Approval is currently editor-level. Server authorization and published-version enforcement require backend integration.</small>
 </div>;
}
export function BlockFields({ block, change, omitBody = false, pages = [] }: { block: Block; change: (block: Block) => void; omitBody?: boolean; pages?: readonly CourseNode[] }) {
  if (block.kind === 'learning-asset') return <CourseAssetFields block={block} change={change}/>;
  if (block.kind === 'assessment') return <AssessmentFields block={block} change={change}/>;
  if (block.kind === 'button') return <PageButtonFields block={block} change={change} pages={pages}/>;
  if (block.kind === 'flashcard') return <p>Edit the deck and its cards on the canvas.</p>;
  return <>{block.kind === 'learning-activity' && <GenericActivityEditor block={block} change={change}/ >}{(block.kind==='learning-activity'?[]:registry[block.kind]?.fields||[]).filter(([key]) => !omitBody || key !== 'body').map(([key, label, , multiline]) => {
    const props = { value: block.fields[key] ?? '', onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      change({ ...block, updatedAt: Date.now(), fields: { ...block.fields, [key]: event.target.value,  } }) };
    return <label key={key}>{label}{multiline ? <textarea rows={3} {...props}/> : <input {...props}/>}</label>;
  })}{supportsTextAnimation(block.kind) && <TextAnimationSettings key={block.id} block={block} change={change} sample={registry[block.kind].render(block, [])}/> }</>;
}
export function StudentPage({ page, focus = false, navigation, moduleContext }: {
  page: CourseNode; focus?: boolean; navigation?: PageButtonNavigation; moduleContext?: LearnerModuleContext;
}) {
  const objectives = page.learningObjectives?.filter(item => item.trim()) ?? [];
  function render(parent: string): ReactNode[] {
    return page.blocks.filter(block => block.parentId === parent).map(block => <section key={block.id}
      style={block.kind === 'layout-cell' ? { flex: `${Math.max(5, Number(block.fields.width) || 50)} 1 0%`, minWidth: 0 } : undefined}
      className={'studio-learner-block studio-content-' + block.kind}>
      {block.kind === 'tabs' ? <><h3>{block.fields.title}</h3><Tabs labels={page.blocks.filter(p=>p.parentId===block.id && p.kind==='tab-panel').map(p=>p.fields.title)}>{render(block.id)}</Tabs></> : <AnimatedText block={block}>{registry[block.kind]?.render(block, render(block.id), navigation) ?? <p>{block.fields.body}</p>}</AnimatedText>}
    </section>);
  }
  return <article className={focus ? 'studio-student focus' : 'studio-student'}>
    {moduleContext && <LearnerModuleHeader context={moduleContext}/>}
    <LessonCover cover={page.cover}/><h2>{page.icon && <span aria-hidden="true">{page.icon} </span>}{page.title || 'Untitled page'}</h2><p>{page.description}</p>
    {!focus && objectives.length > 0 && <section className="studio-learner-block cv-lesson-objectives" aria-label="Lesson objectives">
      <h3>By the end of this lesson</h3><ul>{objectives.map((objective, index) => <li key={index}>{objective}</li>)}</ul>
    </section>}
    {focus ? page.blocks.filter(block => registry[block.kind]?.activity).map(block => <section key={block.id} className="studio-learner-block">
      {registry[block.kind].render(block, [])}</section>) : render(page.id)}
  </article>;
}


