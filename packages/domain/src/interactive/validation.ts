import { validate as validateAnimation, type Animation } from '../../../contracts/animation';
import { INTERACTIVE_SCHEMA, interactiveFormats, experimentModels, type InteractiveDefinition, type FormativeCheck, type LearningChapter, type LearningVisual, type LessonPlan, learningModels, visualKinds, animationPresets } from '../../../contracts/interactiveAsset';
import { initialModels, modelFor, validateModel, teacherFields, defaults } from './registry';

function obj(value:unknown, keys:readonly string[], name:string): Record<string,unknown> {
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!keys.includes(k))) throw Error('Invalid '+name+': unexpected fields or object.');
 return value as Record<string,unknown>;
}
function text(value:unknown,max:number,name:string,optional=false):string {
 if(typeof value!=='string'||value.length>max||(!optional&&!value.trim())) throw Error('Invalid '+name+'.');
 return value;
}
const choose=<T extends string>(value:unknown,options:readonly T[],name:string):T=>{
 if(typeof value!=='string'||!options.includes(value as T))throw Error('Invalid '+name+'.');return value as T;
};
export function validateInteractiveStory(value:unknown):Animation {
 const a=obj(value,['title','chapters','scenes'],'story');
 if(!Array.isArray(a.scenes)||!a.scenes.length)throw Error('Add a story scene.');
 for(const raw of a.scenes) {
  const s=obj(raw,['title','description','duration','elements','actions'],'scene');
  if(!Array.isArray(s.elements)||!Array.isArray(s.actions))throw Error('Invalid scene elements or actions.');
  for(const e of s.elements) obj(e,['id','type','labels','values','start','effectDuration','x','y','w','h','r','x2','y2','d','text','fill','stroke','size','opacity'],'element');
  for(const rawAction of s.actions){const action=obj(rawAction,['at','target','duration','to'],'action');obj(action.to,['x','y','opacity','scale','rotate'],'transform');}
 }
 if(a.chapters!==undefined) {if(!Array.isArray(a.chapters))throw Error('Invalid story chapters.');a.chapters.forEach(c=>obj(c,['at','title','description'],'chapter'));}
 const story=validateAnimation(value);
 if(!story.chapters?.length)throw Error('Add at least one story chapter.');
 const duration=story.scenes.reduce((n,s)=>n+s.duration,0);
 if(story.chapters.some(c=>!c.title.trim()||!c.description.trim()||c.at>=duration))throw Error('Every chapter must have a title, explanation and start before the story ends.');
 if(duration>300)throw Error('Limit an asset story to five minutes.');
 return story;
}
const id=(v:unknown)=>{const result=text(v,70,'identifier');if(!/^[a-zA-Z0-9_-]+$/.test(result))throw Error('Invalid identifier.');return result;};
const num=(v:unknown,min:number,max:number,name:string)=>{if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)throw Error('Invalid '+name+'.');return v;};
function check(value:unknown):FormativeCheck {
 const c=obj(value,['question','options','correct','feedback'],'formative check');
 if(!Array.isArray(c.options)||c.options.length<2||c.options.length>5||typeof c.correct!=='number'||!Number.isInteger(c.correct)||c.correct<0||c.correct>=c.options.length)throw Error('Invalid formative options or correct index.');
 return {question:text(c.question,360,'question'),options:c.options.map(o=>text(o,180,'option')),correct:c.correct,feedback:text(c.feedback,500,'feedback')};
}
export function validateChapter(value:unknown):LearningChapter {
 const c=obj(value,['id','title','description','duration','layout','visuals','check'],'chapter');
 if(!Array.isArray(c.visuals)||c.visuals.length>6)throw Error('Invalid chapter visuals (maximum six).');
 const visuals=c.visuals.map(raw=>{
  const v=obj(raw,['id','kind','title','animation','trigger','duration','labels','story'],'visual');
  const kind=choose(v.kind,visualKinds,'visual kind');
  const result:LearningVisual={id:id(v.id),kind,title:text(v.title,100,'visual title'),animation:choose(v.animation,animationPresets,'animation preset'),trigger:choose(v.trigger,['chapter','interaction'],'animation trigger'),duration:num(v.duration,.2,10,'animation duration')};
  if(kind==='diagram'){if(!Array.isArray(v.labels)||v.labels.length<2||v.labels.length>6)throw Error('Invalid process labels.');result.labels=v.labels.map(l=>text(l,80,'process label'));}else if(v.labels!==undefined)throw Error('Invalid labels for this visual.');
  if(kind==='svg-story'){result.story=validateInteractiveStory(v.story);if(result.story.scenes.reduce((n,s)=>n+s.duration,0)>Number(c.duration))throw Error('Invalid SVG story exceeds chapter duration.');}else if(v.story!==undefined)throw Error('Invalid story for this visual.');
  return result;
 });
 if(new Set(visuals.map(v=>v.id)).size!==visuals.length)throw Error('Invalid duplicate visual IDs.');
 return {id:id(c.id),title:text(c.title,120,'chapter title'),description:text(c.description,1500,'chapter explanation'),duration:num(c.duration,2,60,'chapter duration'),layout:choose(c.layout,['stack','grid'],'chapter layout'),visuals,...(c.check!==undefined?{check:check(c.check)}:{})};
}
export function validatePlan(value:unknown):LessonPlan{
 const p=obj(value,['title','description','chapters','models'],'lesson plan');
 if(!Array.isArray(p.chapters)||!p.chapters.length||p.chapters.length>20)throw Error('Invalid chapter plan.');
 const chapters=p.chapters.map(raw=>{const c=obj(raw,['title','description','visuals'],'plan chapter');if(!Array.isArray(c.visuals)||c.visuals.length>6)throw Error('Invalid visual plan.');return {title:text(c.title,120,'chapter title'),description:text(c.description,1500,'chapter explanation'),visuals:c.visuals.map(v=>choose(v,visualKinds,'visual kind'))};});
 const result:LessonPlan={title:text(p.title,120,'title'),description:text(p.description,500,'description'),chapters};
 if(p.models!==undefined){
  const allowed=new Set(chapters.flatMap(c=>c.visuals.map(modelFor).filter(Boolean))),settings=obj(p.models,[...allowed] as string[],'suggested model settings');
  const models:InteractiveDefinition['models']={};
  for(const m of learningModels)if(Object.hasOwn(settings,m)){
   const proposed=obj(settings[m],Object.keys(teacherFields(m)),'suggested model parameter');
   models[m]=validateModel(m,{...defaults[m],...proposed});
  }
  result.models=models;
 }
 return result;
}
export function validateInteractiveDefinition(value:unknown):InteractiveDefinition {
 let serialized:string;
 try {serialized=JSON.stringify(value);}catch{throw Error('Invalid JSON asset.');}
 if(!serialized||serialized.length>180_000)throw Error('Asset JSON exceeds the 180,000-character limit.');
 const v=obj(value,['schemaVersion','format','title','description','subject','audience','objective','collection','chapters','models'],'interactive asset');
 if(v.schemaVersion!==INTERACTIVE_SCHEMA)throw Error('Unsupported asset schema version. Create a fresh P03.1 asset.');
 if(!Array.isArray(v.chapters)||!v.chapters.length||v.chapters.length>20)throw Error('Invalid chapters (1–20 required).');
 const chapters=v.chapters.map(validateChapter);
 if(new Set(chapters.map(c=>c.id)).size!==chapters.length)throw Error('Invalid duplicate chapter IDs.');
 const expected=initialModels(chapters),models=obj(v.models,learningModels,'model inputs'),result:InteractiveDefinition['models']={};
 if(Object.keys(models).length!==Object.keys(expected).length||Object.keys(expected).some(k=>!Object.hasOwn(models,k)))throw Error('Invalid model configuration for selected visuals.');
 for(const m of learningModels)if(Object.hasOwn(models,m))result[m]=validateModel(m,models[m]);
 const format=choose(v.format,interactiveFormats,'format');
 return {schemaVersion:INTERACTIVE_SCHEMA,format,title:text(v.title,120,'title'),description:text(v.description,500,'description'),subject:text(v.subject,100,'subject'),audience:text(v.audience,100,'audience'),objective:text(v.objective,500,'objective'),collection:text(v.collection,120,'collection',true),chapters,models:result};
}
export function validateTeacherNotes(value:unknown):string {return text(value??'',5000,'private teacher notes',true);}
export function parseInteractiveJson(json:string){if(json.length>180_000)throw Error('Asset JSON is too large.');return validateInteractiveDefinition(JSON.parse(json));}
