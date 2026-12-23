import type { InteractiveDefinition,LearningModel } from '../../../../../contracts/interactiveAsset';
import type { RuntimeCommand,RuntimeEvent } from '../../../../../contracts/learningRuntime';
import { modelFor,updateModel,validateModel } from '../../../../../domain/src/interactive/registry';
import type { ExperimentState } from '../../../../../domain/src/interactive/models';
import type { Clock } from '../models';
import { record,numberIn } from '../registry';
import {chapterAnimationDuration} from './chapterMotion';
export function chapterStarts(def:InteractiveDefinition){let offset=0;return def.chapters.map(c=>{const start=offset;offset+=c.duration;return start;});}
export function chapterIndex(def:InteractiveDefinition,position:number){return chapterStarts(def).reduce((last,start,i)=>position>=start?i:last,0);}
export function interactiveDriver(definition:InteractiveDefinition,clock:Clock,notify:(event?:RuntimeEvent)=>void){
 const starts=chapterStarts(definition),duration=definition.chapters.reduce((n,c)=>n+c.duration,0);
 const initial=()=>structuredClone(definition.models) as Partial<Record<LearningModel,ExperimentState>>;
 let inputs=initial(),answers:Record<string,number>={},position=0,speed=1,playing=false,frame:number|undefined,anchor=0,startedAt=0,completed=false,changeCount=0,animationEpoch=0,timelineEngaged=false,lastReport=0;
 const index=()=>chapterIndex(definition,position),current=()=>definition.chapters[index()];
 const state=()=>({position,duration,speed,playing,chapter:current().title,chapterIndex:index(),inputs:structuredClone(inputs),answers:{...answers},completed,changeCount,animationEpoch,timelineEngaged});
 function finish(){if(position===duration&&!completed&&definition.chapters.every(c=>!c.check||answers[c.id]===c.check.correct)){completed=true;notify({type:'activity-completed'});}}
 function pause(){if(frame!==undefined)clock.cancel(frame);frame=undefined;if(playing){playing=false;notify({type:'playback-paused'});}}
 function move(p:number,force=true){const before=index();position=Math.max(0,Math.min(duration,p));if(before!==index())notify({type:'chapter-changed',chapter:current().title});if(force||Math.abs(position-lastReport)>=.25){lastReport=position;notify({type:'position-changed',seconds:position});}else notify();finish();}
 function playbackEnd(){const chapterEnd=starts[index()]+current().duration,end=starts[index()]+(chapterAnimationDuration(current())||current().duration);return end===chapterEnd&&end!==duration?end-.0001:end;}
 function tick(){if(!playing)return;const limit=playbackEnd();move(Math.min(limit,anchor+(clock.now()-startedAt)/1000*speed),false);if(position>=limit)pause();else frame=clock.schedule(tick);}
 function update(name:string,value:string|number){
  const [m,field,...rest]=name.split(':');const model=m as LearningModel;
  if(rest.length||!field||!Object.hasOwn(inputs,model)||!current().visuals.some(v=>modelFor(v.kind)===model))throw Error('Unknown input for this chapter.');
  inputs={...inputs,[model]:updateModel(model,inputs[model]!,field,value)};changeCount++;
  notify(typeof value==='string'?{type:'text-changed',name}:{type:'parameter-changed',name,value});
 }
 return {state,restrict:pause,dispose:pause,restore(snapshot:unknown){
  if(!record(snapshot)||!record(snapshot.inputs)||!record(snapshot.answers)||!numberIn(snapshot.position,0,duration)||!numberIn(snapshot.speed,.25,4)||typeof snapshot.completed!=='boolean')throw Error('Invalid learning snapshot.');
  const next=initial();if(Object.keys(next).length!==Object.keys(snapshot.inputs).length)throw Error('Invalid snapshot models.');
  for(const m of Object.keys(next) as LearningModel[]){next[m]=validateModel(m,snapshot.inputs[m]);}
  const a:Record<string,number>={};for(const [id,v] of Object.entries(snapshot.answers)){const c=definition.chapters.find(c=>c.id===id);if(!c?.check||!Number.isInteger(v)||!numberIn(v,0,c.check.options.length-1))throw Error('Invalid snapshot answer.');a[id]=v;}
  pause();inputs=next;answers=a;position=snapshot.position;speed=snapshot.speed;completed=snapshot.completed;animationEpoch=Number.isSafeInteger(snapshot.animationEpoch)&&Number(snapshot.animationEpoch)>=0?Number(snapshot.animationEpoch):0;timelineEngaged=typeof snapshot.timelineEngaged==='boolean'?snapshot.timelineEngaged:position>starts[index()];changeCount=Number.isSafeInteger(snapshot.changeCount)&&Number(snapshot.changeCount)>=0?Number(snapshot.changeCount):0;notify();
 },command(command:RuntimeCommand){
  switch(command.type){
   case 'text':case 'parameter':update(command.name,command.value);break;
   case 'answer':{const c=current(),v=command.option;if(!c.check||!Number.isInteger(v)||!numberIn(v,0,c.check.options.length-1))throw Error('Invalid formative answer.');answers={...answers,[c.id]:v};changeCount++;notify({type:'answer-submitted',response:v});finish();break;}
   case 'reset':pause();inputs=initial();answers={};speed=1;completed=false;changeCount=0;animationEpoch=0;timelineEngaged=false;move(0);break;
   case 'seek':if(!numberIn(command.seconds,0,duration))throw Error('Invalid timeline position.');pause();{const next=chapterIndex(definition,command.seconds),atStart=command.seconds===starts[next];timelineEngaged=next===index()?(timelineEngaged||!atStart):!atStart;if(atStart)animationEpoch++;move(command.seconds);}break;
   case 'play':if(playing)break;if(position>=playbackEnd()){move(starts[index()]);}if(position===starts[index()])animationEpoch++;timelineEngaged=true;playing=true;anchor=position;startedAt=clock.now();frame=clock.schedule(tick);notify({type:'playback-started'});break;
   case 'pause':pause();break;
   case 'speed':if(!numberIn(command.speed,.25,4))throw Error('Invalid playback speed.');anchor=position;startedAt=clock.now();speed=command.speed;notify();break;
   default:throw Error('Unsupported learning action.');
  }
 }};
}
