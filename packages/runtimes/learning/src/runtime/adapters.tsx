import { useEffect, useRef } from 'react';
import type { CourseNode } from '../../../../domain/src/course/courseModel';
import { StudentPage, registry as blocks } from '../blockRegistry';
import { validate as animationDefinition } from '../../../animation/src/engine';
import { Visual } from '../../../animation/src/components';
import { BrowserPythonRuntime } from '../../../python/src/runtime';
import { TraceViewer } from '../../../../../apps/academy/src/python-lab/TraceViewer';
import { animationDriver, animationFrame, practiceDriver, practiceQuestion, simulationDefinition, simulationDriver } from './models';
import { pythonCode, pythonDriver } from './pythonDriver';
import { record, RuntimeRegistry } from './registry';
import type { RuntimeView } from './RuntimeHost';
import { registerVideo } from './videoAdapter';
import { registerInteractive } from './interactive/register';

export function MountNode({ node }: { node: HTMLElement }) {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    container.current?.append(node);
    return () => { node.remove(); };
  }, [node]);
  return <div ref={container}/>;
}

function coursePage(value: unknown): CourseNode {
  if (!record(value) || value.kind !== 'page' || value.schemaVersion !== 2 ||
      typeof value.id !== 'string' || typeof value.title !== 'string' || typeof value.description !== 'string' ||
      (value.cover !== undefined && typeof value.cover !== 'string') ||
      (value.icon !== undefined && typeof value.icon !== 'string') ||
      (value.learningObjectives !== undefined && (!Array.isArray(value.learningObjectives) ||
        !value.learningObjectives.every(item => typeof item === 'string'))) ||
      !Array.isArray(value.blocks) || value.blocks.length > 200) throw Error('Invalid course page.');
  const byId = new Map<string, string>();
  for (const block of value.blocks) {
    if (!record(block) || typeof block.id !== 'string' || !block.id || block.id === value.id || byId.has(block.id) ||
        typeof block.parentId !== 'string' || typeof block.kind !== 'string' || !Object.hasOwn(blocks, block.kind) ||
        !record(block.fields) || !Object.values(block.fields).every(field => typeof field === 'string')) {
      throw Error('Invalid or unsupported course block.');
    }
    byId.set(block.id, block.parentId);
  }
  for (const id of byId.keys()) {
    const visited = new Set<string>();
    let next = id;
    while (next !== value.id) {
      if (visited.has(next) || !byId.has(next)) throw Error('Invalid course block hierarchy.');
      visited.add(next);
      next = byId.get(next)!;
    }
  }
  return value as unknown as CourseNode;
}

const noop = () => {};

export function createLearningRegistry(videoOrigins: ReadonlySet<string> = new Set()) {
  const registry = new RuntimeRegistry<RuntimeView>();
  registry.register({
    id: 'course-page', kind: 'course-block', version: '1', capabilities: ['reset'],
    validate: asset => { coursePage(asset.content); },
    create(asset) {
      const page = coursePage(asset.content);
      let epoch = 0;
      return { driver: { command: () => { epoch++; }, state: () => null },
        view: () => <StudentPage key={epoch} page={page}/> };
    },
  });
  registry.register({
    id: 'animation-v2.1', kind: 'animation', version: '2.1',
    capabilities: ['play', 'pause', 'seek', 'speed', 'reset', 'restore'],
    validate: asset => { animationDefinition(asset.content); },
    create(asset, notify) {
      const animation = animationDefinition(asset.content);
      const driver = animationDriver(animation, {
        now: () => performance.now(), schedule: callback => requestAnimationFrame(callback),
        cancel: id => cancelAnimationFrame(id),
      }, notify);
      return { driver, view: () => {
        const state = driver.state();
        const { scene, time } = animationFrame(animation, state.position);
        return <>
          <p>{state.chapter}</p>
          <svg aria-label={scene.title} role="img" viewBox="0 0 640 360"
            style={{width:'100%', display:'block', background:'#0f172a', borderRadius:8}}>
            {scene.elements.map(element => <Visual key={element.id} e={element} s={scene} t={time}/>)}
          </svg>
        </>;
      } };
    },
  });
  registry.register({
    id: 'registered-simulation', kind: 'simulation', version: '1',
    capabilities: ['parameter', 'reset', 'restore'],
    validate: asset => { simulationDefinition(asset.content); },
    create(asset, notify) {
      const driver = simulationDriver(asset.content, notify);
      const { model } = driver;
      return { driver, view: ({ runtime }) => {
        const { value, output } = driver.state();
        return <>
          <label>{model.label} <input type="range" min={model.min} max={model.max} step={model.step}
            value={value} disabled={!runtime.allows('parameter')}
            onChange={event => void runtime.dispatch({ type:'parameter', name:model.parameter, value:Number(event.target.value) })}/> {value}</label>
          <p><output>{model.output}: {output}</output></p>
        </>;
      } };
    },
  });
  registry.register({
    id: 'browser-python', kind: 'python', version: '1',
    capabilities: ['edit-code', 'run-code', 'reset', 'restore'],
    validate: asset => { pythonCode(record(asset.content) ? asset.content.code : undefined); },
    create(asset, notify) {
      const source = pythonCode(record(asset.content) ? asset.content.code : undefined);
      const node = document.createElement('div');
      node.hidden = true;
      const driver = pythonDriver(source, new BrowserPythonRuntime(node), notify);
      return { driver, view: function PythonView({ runtime }) {
        const { code, busy, result, generation } = driver.output();
        const heading = useRef<HTMLHeadingElement>(null);
        const editor = useRef<HTMLTextAreaElement>(null);
        return <>
          <label>Python code <textarea ref={editor} rows={7} maxLength={50000} spellCheck={false} value={code}
            style={{display:'block', width:'100%', fontFamily:'monospace'}} readOnly={busy || !runtime.allows('edit-code')}
            onChange={event => void runtime.dispatch({type:'edit-code', code:event.target.value})}/></label>
          <button disabled={busy || !runtime.allows('run-code')} onClick={() => void runtime.dispatch({type:'run-code', trace:false})}>Run</button>{' '}
          <button disabled={busy || !runtime.allows('run-code')} onClick={() => void runtime.dispatch({type:'run-code', trace:true})}>Run and trace</button>
          {busy && <p role="status">Running Python…</p>}
          {result && <><pre aria-label="Standard output">{result.stdout}</pre>
            {(result.stderr || result.error) && <pre role="alert">{result.stderr || result.error?.message}</pre>}
            {'frames' in result && <TraceViewer key={generation} result={result} source={code} onLine={noop}
              onBack={() => editor.current?.focus()} headingRef={heading} active={runtime.mode !== 'follow-host'}/>}</>}
          <MountNode node={node}/>
        </>;
      } };
    },
  });
  registry.register({
    id: 'formative-mcq', kind: 'assessment', version: '1',
    capabilities: ['answer', 'reset', 'restore'],
    validate: asset => { practiceQuestion(asset.content); },
    create(asset, notify) {
      const driver = practiceDriver(asset.content, notify);
      return { driver, view: ({ runtime }) => {
        const { prompt, options, feedback } = driver.question;
        const { answer, correct } = driver.state();
        return <fieldset disabled={!runtime.allows('answer') || answer !== null}>
          <legend>{prompt}</legend>
          {options.map((option, index) => <p key={index}>
            <button onClick={() => void runtime.dispatch({ type:'answer', option:index })}>{option}</button>
          </p>)}
          {answer !== null && <p role="status">{correct ? 'Correct.' : 'Incorrect.'} {feedback}</p>}
        </fieldset>;
      } };
    },
  });
  return registerInteractive(registerVideo(registry, new Set(videoOrigins)));
}
