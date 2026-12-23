import {afterEach,describe,expect,it,vi} from 'vitest';
import {cleanup,render,screen,fireEvent,waitFor} from '@testing-library/react';
import {InteractiveView} from './InteractiveView';
import {interactiveDriver,chapterStarts} from './driver';
import {chapterAnimationDuration,sequenceStage} from './chapterMotion';
import type {RuntimeSession} from '../registry';
import type {RuntimeCommand} from '../../../../../contracts/learningRuntime';
import type {InteractiveDefinition} from '../../../../../contracts/interactiveAsset';
import {flagshipAssets,chapterFromPlan,draftFromChapters} from '../../../../../domain/src/interactive/flagship';

afterEach(cleanup);
function fixture(key:string){return structuredClone(flagshipAssets.find(a=>a.key===key)!.definition);}
function harness(def:InteractiveDefinition){
 let now=0,tick=()=>{};
 const driver=interactiveDriver(def,{now:()=>now,schedule:fn=>{tick=fn;return 1;},cancel:()=>{}},vi.fn());
 const runtime={allows:()=>true,dispatch:async(command:RuntimeCommand)=>driver.command(command)} as unknown as RuntimeSession;
 const view=()=> <InteractiveView definition={def} state={driver.state()} runtime={runtime}/>;
 const rendered=render(view());
 const redraw=()=>rendered.rerender(view());
 return {driver,...rendered,redraw,cmd:(command:RuntimeCommand)=>{driver.command(command);redraw();},advance:(ms:number)=>{now+=ms;tick();redraw();}};
}
const opacity=(el:Element)=>Number((el as HTMLElement).style.opacity);

describe('P03.2 animation playback regression',()=>{
 it('renders process stages from the playhead, freezes on pause, seeks backwards and actually replays',async()=>{
  const h=harness(fixture('llm')),stages=()=>Array.from(h.container.querySelectorAll('.journey-step')).map(opacity);
  expect(stages()).toEqual([1,1,1,1,1]); // teacher can immediately inspect the initial content
  h.cmd({type:'play'});expect(stages()).toEqual([.16,.16,.16,.16,.16]);
  h.advance(2200);const midpoint=stages();expect(midpoint[0]).toBe(1);expect(midpoint.at(-1)).toBe(.16);
  h.cmd({type:'pause'});h.advance(1500);expect(stages()).toEqual(midpoint);
  h.cmd({type:'seek',seconds:0});expect(stages()).toEqual([.16,.16,.16,.16,.16]);
  h.cmd({type:'seek',seconds:5});expect(stages()).toEqual([1,1,1,1,1]);
  fireEvent.click(screen.getByRole('button',{name:'Replay chapter'}));
  await waitFor(()=>expect(h.driver.state().playing).toBe(true));h.redraw();expect(h.driver.state().position).toBe(0);expect(stages()[0]).toBe(.16);
 });
 it('stops a legacy one-second fade at the actual visual end instead of running a twelve-second empty timer',()=>{
  const def=fixture('tokenizer');def.chapters[0].visuals.forEach(v=>{v.animation='fade';v.duration=1;});
  const h=harness(def);expect(chapterAnimationDuration(def.chapters[0])).toBe(1);
  expect(screen.getByRole('slider',{name:'Chapter animation timeline'})).toHaveAttribute('max','1');
  h.cmd({type:'play'});const body=()=>h.container.querySelector('[data-animation-progress]')!;
  expect(opacity(body())).toBeCloseTo(.2);h.advance(500);expect(opacity(body())).toBeCloseTo(.6);
  h.advance(800);expect(h.driver.state().position).toBe(1);expect(h.driver.state().playing).toBe(false);expect(opacity(body())).toBe(1);
 });
 it('visibly reveals individual tokens and does not change the sentence or token mode',()=>{
  const h=harness(fixture('tokenizer')),tokens=()=>Array.from(h.container.querySelectorAll('.ir-token')).map(opacity);
  const before=h.driver.state().inputs;
  expect(tokens().length).toBeGreaterThan(2);
  h.cmd({type:'play'});expect(tokens().every(o=>o===.16)).toBe(true);
  h.advance(2000);expect(tokens()[0]).toBe(1);expect(tokens().at(-1)).toBeLessThan(1);
  expect(h.driver.state().inputs).toEqual(before);
  h.advance(4000);expect(tokens().every(o=>o===1)).toBe(true);
  expect(h.driver.state().playing).toBe(false);
 });
 it('draws actual regression line segments using the chapter clock without implicitly training the model',()=>{
  const chapter=chapterFromPlan({title:'Regression',description:'Fit a line',visuals:['regression-fit']},'fit');
  const def=draftFromChapters('Regression','Fit','AI','College','Learn regression',[chapter]);
  const h=harness(def),line=()=>h.container.querySelector('.xv-board path[stroke-dashoffset]')!;
  const before=h.driver.state().inputs;
  h.cmd({type:'play'});expect(line()).toHaveAttribute('stroke-dashoffset','1');
  h.cmd({type:'speed',speed:2});h.advance(1800);expect(Number(line().getAttribute('stroke-dashoffset'))).toBeLessThan(1);
  h.cmd({type:'pause'});const value=line().getAttribute('stroke-dashoffset');h.advance(1000);expect(line()).toHaveAttribute('stroke-dashoffset',value);
  h.cmd({type:'seek',seconds:5});expect(line()).toHaveAttribute('stroke-dashoffset','0');expect(h.driver.state().inputs).toEqual(before);
 });
 it('keeps interaction-only presets out of the chapter playback controls',()=>{
  const def=fixture('tokenizer');def.chapters[0].visuals.forEach(v=>{v.trigger='interaction';v.animation='fade';});
  const h=harness(def);
  expect(chapterAnimationDuration(def.chapters[0])).toBe(0);
  expect(screen.queryByRole('button',{name:'Play animation'})).not.toBeInTheDocument();
  expect(screen.getByRole('textbox',{name:'Your sentence'})).toBeEnabled();
 });
 it('keeps the original 48-second RAG sequence and changes the rendered story at different times',()=>{
  const h=harness(fixture('rag'));expect(screen.getByRole('slider',{name:'Chapter animation timeline'})).toHaveAttribute('max','48');
  const before=h.container.querySelector('.ir-story-canvas svg')!.getAttribute('aria-label');
  h.cmd({type:'play'});h.advance(10000);
  expect(h.container.querySelector('.ir-story-canvas svg')!.getAttribute('aria-label')).not.toBe(before);
  h.cmd({type:'pause'});h.cmd({type:'seek',seconds:0});expect(h.container.querySelector('.ir-story-canvas svg')!.getAttribute('aria-label')).toBe(before);
  h.cmd({type:'seek',seconds:chapterStarts(fixture('rag'))[1]});expect(h.driver.state().chapterIndex).toBe(1);
 });
 it('finishes the last staggered stage even for a long token sequence',()=>{
  expect(sequenceStage(1,179,180)).toBe(1);expect(sequenceStage(0,0,180)).toBe(0);
 });
});
