import { lazy, Suspense, useId, useState } from 'react';
import { parseDefinition, resolveState, dispatch, type Definition, type Value, type Component } from './engine';
import { GradedTask } from './CourseInteractionAssessment';
import type { AssessmentAddress } from '../../../../packages/runtimes/learning/src/WrittenAssessment';
import type { Block } from '../../../../packages/domain/src/course/courseModel';
import { placement } from './runtimeLayout';
import './interactive.css';

const Python = lazy(() => import('./PythonAdapter'));
const Canvas = lazy(() => import('./Canvas'));
const fmt = (value: Value | undefined): string => typeof value === 'number' ? String(Number(value.toFixed(4))) : Array.isArray(value) ? JSON.stringify(value) : String(value ?? '');
const values = (value: Value | undefined): Value[] => Array.isArray(value) ? value : [];
const number = (value: Value | undefined, fallback = 0): number => typeof value === 'number' && Number.isFinite(value) ? value : fallback;

export function InteractionRuntime({ definition, address, blockId }: { definition: Definition; address?: AssessmentAddress; blockId?: string }) {
  const [state, setState] = useState(() => structuredClone(definition.variables));
  const [resetKey, setResetKey] = useState(0);
  const [attempts, setAttempts] = useState(0);
  const [passed, setPassed] = useState(false);
  const [hint, setHint] = useState(false);
  const [error, setError] = useState('');
  const uid = useId();
  let get: ReturnType<typeof resolveState>;
  try { get = resolveState(definition, state); }
  catch (failure) { return <div role="alert">{String(failure)} <button onClick={() => setState(structuredClone(definition.variables))}>Reset</button></div>; }
  const event = (component: Component, kind: 'click' | 'change', value?: Value) => {
    try { setState(dispatch(definition, state, component, kind, value)); setError(''); }
    catch (failure) { setError(String(failure)); }
  };
  const render = (component: Component) => {
    const props = Object.fromEntries(Object.entries(component.props).map(([key, value]) => [key, get(value)]));
    if (props.visible === false) return null;
    const value = component.bind ? state[component.bind] : props.value;
    const change = (next: Value) => { if (component.bind && props.enabled !== false) event(component, 'change', next); };
    const id = uid + component.id;
    const options = values(props.options);
    const labels = values(props.labels);
    switch (component.type) {
      case 'slider': return <label htmlFor={id}>{component.label}<input id={id} type="range" disabled={!component.bind || props.enabled === false} min={number(props.min)} max={number(props.max, 100)} step={number(props.step, 1)} value={number(value)} onChange={e => change(Number(e.target.value))}/><output>{fmt(value)}</output></label>;
      case 'number': return <label htmlFor={id}>{component.label}<input id={id} type="number" disabled={props.enabled === false} min={number(props.min)} max={number(props.max, 100)} step={number(props.step, 1)} value={number(value)} onChange={e => { if (e.target.value) change(Number(e.target.value)); }}/></label>;
      case 'select': return <label htmlFor={id}>{component.label}<select id={id} disabled={props.enabled === false} value={JSON.stringify(value)} onChange={e => change(JSON.parse(e.target.value) as Value)}>{options.map((option, index) => <option key={index} value={JSON.stringify(option)}>{fmt(labels[index] ?? option)}</option>)}</select></label>;
      case 'checkbox': return <label><input type="checkbox" disabled={props.enabled === false} checked={value === true} onChange={e => change(e.target.checked)}/>{component.label}</label>;
      case 'button': return <button type="button" disabled={props.enabled === false} onClick={() => event(component, 'click')}>{component.label}</button>;
      case 'text': return component.bind ? <label>{component.label}<input disabled={props.enabled === false} value={fmt(value)} onChange={e => change(e.target.value.slice(0, 10000))}/></label> : <p>{component.label} {fmt(value)}</p>;
      case 'metric': return <div className="ile-metric"><small>{component.label}</small><strong>{fmt(value)}</strong></div>;
      case 'bar': return <div><h4>{component.label}</h4>{values(value).map((item, index) => <div className="ile-chart-row" key={index}><span>{fmt(labels[index] ?? index + 1)}</span><b>{fmt(item)}</b></div>)}</div>;
      case 'matrix': case 'table': return <div className="ile-scroll"><table><caption>{component.label}</caption><tbody>{values(value).map((row, index) => <tr key={index}>{values(row).map((cell, col) => <td key={col}>{fmt(cell)}</td>)}</tr>)}</tbody></table></div>;
      case 'tokens': case 'pipeline': return <div><h4>{component.label}</h4><div className="ile-chips">{(component.type === 'pipeline' ? labels : values(value)).map((item, index) => <span key={index}>{fmt(item)}</span>)}</div></div>;
      case 'scatter': case 'vector': case 'canvas': return <Suspense fallback={<p>Loading visualization…</p>}><Canvas type={component.type} label={component.label} props={props}/></Suspense>;
      case 'python-lab': case 'python-code': return <Suspense fallback={<p>Loading Python runtime…</p>}><Python key={resetKey} type={component.type} props={props}/></Suspense>;
      default: return null;
    }
  };
  return <section className="ile-runtime"><header><h3>{definition.title}</h3><p>{definition.description}</p></header>
    <div className={'ile-components' + (definition.components.some(component => component.placement) ? ' ile-positioned' : '')}>
      {definition.components.map((component, index) => <div key={component.id} style={definition.components.some(item => item.placement) ? { gridColumn: `${placement(definition, index).column}/span ${placement(definition, index).width}`, gridRow: `${placement(definition, index).row}/span ${placement(definition, index).height}` } : undefined} className={'ile-component ile-kind-' + component.type}>{render(component)}</div>)}
    </div>
    {error && <p role="alert">{error}</p>}
    {definition.task?.graded ? <GradedTask d={definition} state={state} address={address} blockId={blockId}/> : definition.task && <section className="ile-task"><strong>Practice challenge</strong><p>{definition.task.prompt}</p><button type="button" disabled={passed || attempts >= definition.task.attempts} onClick={() => { setAttempts(count => count + 1); setPassed(get(definition.task!.condition) === true); }}>Check result</button> <button type="button" onClick={() => setHint(open => !open)}>Hint</button><p role="status">{passed ? 'Correct!' : attempts ? `Try again · ${attempts}/${definition.task.attempts} attempts` : 'Not submitted'}</p>{hint && <p>{definition.task.hint}</p>}</section>}
    <button type="button" onClick={() => { setState(structuredClone(definition.variables)); setResetKey(key => key + 1); setAttempts(0); setPassed(false); setHint(false); setError(''); }}>Reset activity</button>
  </section>;
}

export function CourseInteractionBlock({ block, address }: { block: Block; address?: AssessmentAddress }) {
  if (!block.fields.definition) return <><h3>{block.fields.title}</h3><p>{block.fields.body}</p></>;
  try { return <InteractionRuntime key={block.fields.definition} definition={parseDefinition(block.fields.definition)} address={address} blockId={block.id}/>; }
  catch (failure) { return <p role="alert">Interaction unavailable: {String(failure)}</p>; }
}

export function courseInteractionErrors(block: Block) {
  if (!block.fields.definition) return block.fields.body?.trim() ? [] : ['Configure the interactive activity'];
  try { parseDefinition(block.fields.definition); return []; }
  catch (failure) { return [String(failure)]; }
}
