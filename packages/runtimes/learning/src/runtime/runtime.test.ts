import { describe, expect, it, vi } from 'vitest';
import type { LearningAsset, RuntimeEvent } from '../../../../contracts/learningRuntime';
import { validate, stateAt } from '../../../animation/src/engine';
import { continuous } from '../../../animation/src/continuous';
import type { PythonRuntime, TraceResult } from '../../../python/src/runtime';
import { animationDriver, animationFrame, practiceDriver, simulationDriver, simulationDefinition } from './models';
import { pythonDriver } from './pythonDriver';
import { RuntimeRegistry } from './registry';

const asset: LearningAsset = {
  assetId:'test', revision:1, schemaVersion:'1', kind:'simulation', title:'Area', description:'',
  content:{ component:'rectangle-area', initial:2 }, resources:[], runtimeConfig:{}, requiredCapabilities:['parameter'],
};

describe('runtime sessions', () => {
  const register = () => new RuntimeRegistry<null>().register({
    id:'simulation', kind:'simulation', version:'1', capabilities:['parameter','restore','reset'],
    validate: asset => { simulationDefinition(asset.content); },
    create: (asset, notify) => ({ driver:simulationDriver(asset.content, notify), view:null }),
  });
  it('validates schema, registrations, content and capabilities', () => {
    const registry = register();
    expect(registry.resolve(asset).id).toBe('simulation');
    expect(() => registry.register(registry.resolve(asset))).toThrow('already registered');
    expect(() => registry.resolve({...asset, revision:0})).toThrow('envelope');
    expect(() => registry.resolve({...asset, kind:'video'})).toThrow('Unsupported');
    expect(() => registry.resolve({...asset, schemaVersion:'2'})).toThrow('Unsupported');
    expect(() => registry.resolve({...asset, content:{component:'eval', initial:2}})).toThrow('Unknown simulation');
    expect(() => registry.resolve({...asset, requiredCapabilities:['play']})).toThrow('capabilities');
  });
  it('captures a JSON snapshot, restores it, restricts mutations and emits events once', async () => {
    const events: RuntimeEvent[] = [];
    const { runtime } = register().create(asset, 'independent', event => { if (event) events.push(event); });
    const observer = vi.fn();
    const unsubscribe = runtime.subscribe(observer);
    await runtime.start();
    await runtime.start();
    unsubscribe();
    expect(observer).toHaveBeenCalledTimes(2);
    const initial = JSON.stringify(runtime.capture());
    await runtime.dispatch({type:'parameter', name:'width', value:5});
    expect(runtime.capture().state).toEqual({value:5, output:15});
    await runtime.dispatch({type:'parameter', name:'width', value:11});
    expect(runtime.error).toMatch(/Invalid simulation/);
    runtime.setMode('follow-host');
    runtime.restore(JSON.parse(initial));
    expect(runtime.capture().state).toEqual({value:5, output:15});
    runtime.setMode('experiment');
    runtime.restore(JSON.parse(initial));
    expect(runtime.capture().state).toEqual({value:2, output:6});
    runtime.dispose();
    runtime.dispose();
    expect(events.map(event => event.type)).toEqual([
      'asset-loaded','runtime-ready','parameter-changed','runtime-error','runtime-error','parameter-changed','runtime-disposed',
    ]);
  });
  it('cleans up a driver disposed while initializing', async () => {
    let finish!: () => void;
    const dispose = vi.fn(), events = vi.fn();
    const registry = new RuntimeRegistry<null>().register({
      id:'pending', kind:'simulation', version:'1', capabilities:['parameter'], validate:() => {},
      create:() => ({view:null, driver:{state:() => null, dispose, start:() => new Promise<void>(resolve => { finish = resolve; })}}),
    });
    const { runtime } = registry.create(asset, 'preview', events);
    const pending = runtime.start();
    runtime.dispose();
    finish();
    await pending;
    expect(dispose).toHaveBeenCalledOnce();
    expect(events.mock.calls.map(([event]) => event.type)).toEqual(['asset-loaded','runtime-disposed']);
  });
});

it('uses one deterministic clock for seek, playback, completion and replay', () => {
  const animation = validate(continuous);
  let now = 0, tick: (() => void) | undefined;
  const notify = vi.fn();
  const driver = animationDriver(animation, {
    now:() => now, schedule: callback => { tick = callback; return 1; }, cancel: () => { tick = undefined; },
  }, notify);
  const visual = () => {
    const { scene,time } = animationFrame(animation, driver.state().position);
    return scene.elements.map(element => stateAt(element, scene.actions, time));
  };
  driver.command({type:'seek',seconds:18});
  const seek = visual();
  driver.command({type:'reset'});
  driver.command({type:'speed',speed:2});
  driver.command({type:'play'});
  now = 9000; tick?.();
  expect(visual()).toEqual(seek);
  expect(driver.state().chapter).toBe('Index');
  now = 24000; tick?.();
  expect(driver.state().playing).toBe(false);
  expect(notify).toHaveBeenCalledWith({type:'activity-completed'});
  driver.restore({position:18, speed:1});
  expect(visual()).toEqual(seek);
  driver.command({type:'play'});
  driver.dispose();
  expect(tick).toBeUndefined();
});

it('keeps Python code and runs isolated and discards a result after reset', async () => {
  const stop = vi.fn(async () => {});
  let finish!: (output: TraceResult) => void;
  const pending = new Promise<TraceResult>(resolve => { finish = resolve; });
  const fake: PythonRuntime = { initialize:async () => {}, execute:() => pending, trace:() => pending, reset:stop, stop };
  const notify = vi.fn();
  const a = pythonDriver('first', fake, notify);
  const b = pythonDriver('second', {...fake, stop:async () => {}}, vi.fn());
  await a.command({type:'edit-code',code:'edited'});
  const running = a.command({type:'run-code',trace:true});
  expect(b.state()).toEqual({code:'second'});
  await a.command({type:'reset'});
  finish({ok:true,stdout:'stale',stderr:'',error:null,frames:[],truncated:false});
  await running;
  expect(a.output().result).toBeUndefined();
  expect(stop).toHaveBeenCalledOnce();
  expect(notify).not.toHaveBeenCalledWith({type:'code-completed',ok:true});
});

it('grades practice once per attempt and keeps completion out of restoration', () => {
  const notify = vi.fn();
  const driver = practiceDriver({prompt:'Pick A', options:['A','B'], correct:0,feedback:'A'}, notify);
  driver.command({type:'answer',option:0});
  driver.command({type:'answer',option:1});
  expect(driver.state()).toEqual({answer:0,correct:true});
  driver.restore({answer:1});
  expect(driver.state()).toEqual({answer:1,correct:false});
  expect(notify.mock.calls).toEqual([[{type:'answer-submitted',response:0}],[{type:'activity-completed'}]]);
});
