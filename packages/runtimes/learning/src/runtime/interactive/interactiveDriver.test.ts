import {describe,it,expect,vi} from 'vitest';
import {interactiveDriver,chapterStarts} from './driver';
import {flagshipAssets} from '../../../../../domain/src/interactive/flagship';
import {tokenVectors,fruitResult,setFruitLabel} from '../../../../../domain/src/interactive/registry';
const def=flagshipAssets.find(x=>x.key==='rag')!.definition;
const clock={now:()=>0,schedule:()=>1,cancel:()=>{}};
describe('P03.1 learning journey driver',()=>{
 it('keeps learner state independent, validates commands, snapshots and reset',()=>{
  const a=interactiveDriver(def,clock,vi.fn()),b=interactiveDriver(def,clock,vi.fn()),start=a.state();
  a.command({type:'seek',seconds:48});a.command({type:'parameter',name:'rag:k',value:4});
  expect(a.state().inputs.rag?.k).toBe(4);expect(b.state().inputs.rag?.k).toBe(2);
  expect(()=>a.command({type:'parameter',name:'rag:k',value:9})).toThrow();
  expect(()=>a.restore({...start,inputs:{rag:{k:999}}})).toThrow();
  a.restore(start);expect(a.state()).toEqual(start);
  a.command({type:'reset'});expect(a.state()).toEqual(start);
 });
 it('uses sentence edits across chapters and restores the shared state',()=>{
  const lesson=flagshipAssets[0].definition,driver=interactiveDriver(lesson,clock,vi.fn()),starts=chapterStarts(lesson);
  driver.command({type:'seek',seconds:starts[1]});driver.command({type:'text',name:'sentence:text',value:'AI engineers learn'});
  driver.command({type:'seek',seconds:starts[2]});
  expect(tokenVectors(driver.state().inputs.sentence!).map(t=>t.text).join('')).toBe('AIengineerslearn');
  const snapshot=driver.state();driver.command({type:'reset'});driver.restore(snapshot);expect(driver.state()).toEqual(snapshot);
  driver.command({type:'seek',seconds:starts[0]});expect(()=>driver.command({type:'text',name:'sentence:text',value:'bad'})).toThrow();
 });
 it('keeps labeled fruit examples across training and testing chapters',()=>{
  const lesson=flagshipAssets.find(f=>f.key==='machines')!.definition,driver=interactiveDriver(lesson,clock,vi.fn()),starts=chapterStarts(lesson);
  driver.command({type:'seek',seconds:starts[1]});let labels=0;for(let i=0;i<6;i++)labels=setFruitLabel(labels,i,i<3?1:2);
  driver.command({type:'parameter',name:'fruit:labels',value:labels});driver.command({type:'seek',seconds:starts[2]});driver.command({type:'parameter',name:'fruit:train',value:1});
  driver.command({type:'seek',seconds:starts[3]});driver.command({type:'parameter',name:'fruit:test',value:1});expect(fruitResult(driver.state().inputs.fruit!).prediction).toBe(2);
 });
 it('pauses playback at chapter boundaries and completes exactly once after checks and finish',()=>{
  let time=0,tick=()=>{};const notify=vi.fn(),driver=interactiveDriver(def,{now:()=>time,schedule:cb=>{tick=cb;return 1;},cancel:()=>{}},notify);
  driver.command({type:'play'});time=50_000;tick();expect(driver.state().playing).toBe(false);expect(driver.state().chapterIndex).toBe(0);
  driver.command({type:'seek',seconds:48});driver.command({type:'answer',option:0});driver.command({type:'seek',seconds:60});expect(driver.state().completed).toBe(false);
  driver.command({type:'answer',option:1});driver.command({type:'answer',option:1});expect(driver.state().completed).toBe(true);
  expect(notify.mock.calls.filter(([e])=>e?.type==='activity-completed')).toHaveLength(1);
 });
});
