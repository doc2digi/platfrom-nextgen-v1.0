/** Dev-only transport. No Firebase/API writes; import only from the development route. */
import type { AssetClient } from './assetClient';
import type { InteractiveDraft,InteractiveDefinition,InteractiveCatalogueItem } from '../../../../packages/contracts/interactiveAsset';
import { interactiveEnvelope,summarizeInteractive } from '../../../../packages/contracts/interactiveAsset';
import type { LearningAsset } from '../../../../packages/contracts/learningRuntime';
import { validateInteractiveDefinition,validateTeacherNotes } from '../../../../packages/domain/src/interactive/validation';
import {flagshipAssets,planFromDefinition,chapterFromPlan} from '../../../../packages/domain/src/interactive/flagship';
const templateFor=(title:string,prompt:string)=>flagshipAssets.find(f=>f.definition.title.toLowerCase()===title.toLowerCase())??(/machine.*learn|fruit|junior/i.test(title+' '+prompt)?flagshipAssets.find(f=>f.key==='machines'): /llm|sentence|token/i.test(title+' '+prompt)?flagshipAssets[0]:undefined);
export function createDevAssetClient():AssetClient{
 const drafts=new Map<string,InteractiveDraft>(),published=new Map<string,LearningAsset>(),items=new Map<string,InteractiveCatalogueItem>();
 const get=(id:string,revision:number)=>{const d=drafts.get(id);if(!d||d.draftRevision!==revision)throw Error('Draft revision conflict.');return d;};
 return {
  async list(){return {items:structuredClone([...drafts.values()].map(({definition,teacherNotes,...d})=>({...d,definition:summarizeInteractive(definition)}))),truncated:false};},
  async get(id){const d=drafts.get(id);if(!d)throw Error('Draft not found.');return structuredClone(d);},
  async create(definition,notes){const id=crypto.randomUUID(),draft:InteractiveDraft={id,draftRevision:1,publishedRevision:null,visibility:'private',updatedAt:Date.now(),definition:validateInteractiveDefinition(definition),teacherNotes:validateTeacherNotes(notes)};drafts.set(id,structuredClone(draft));return draft;},
  async save(id,revision,definition,notes){const d=get(id,revision),draft={...d,draftRevision:revision+1,definition:validateInteractiveDefinition(definition),teacherNotes:validateTeacherNotes(notes),updatedAt:Date.now()};drafts.set(id,structuredClone(draft));return draft;},
  async publish(id,revision,visibility){const d=get(id,revision),ref={assetId:id,revision:(d.publishedRevision??0)+1},draft={...d,visibility,publishedRevision:ref.revision,draftRevision:revision+1};drafts.set(id,structuredClone(draft));published.set(id+':'+ref.revision,interactiveEnvelope(ref,structuredClone(d.definition)));items.set(id,{ref,title:d.definition.title,description:d.definition.description,collection:d.definition.collection,subject:d.definition.subject,format:d.definition.format,visibility});return {ref,draft:structuredClone(draft)};},
  async remove(id,revision){const d=get(id,revision);if(d.publishedRevision)throw Error('Published assets cannot be deleted.');drafts.delete(id);},
  async catalogue(){return {items:structuredClone([...items.values()]),truncated:false};},
  async view(ref){const a=published.get(ref.assetId+':'+ref.revision);if(!a)throw Error('Revision not found.');return structuredClone(a);},
  async plan(input){const template=templateFor(input.title,input.prompt);return template?planFromDefinition(template.definition):{title:input.title,description:input.objective,chapters:[{title:'Explore the idea',description:input.objective,visuals:['diagram']},{title:'Reflect and review',description:'Summarize what you learned.',visuals:[]}]};},
  async generateChapter(input){const template=templateFor(input.title,input.prompt);const source=template?.definition.chapters.find(c=>c.title===input.chapter.title&&JSON.stringify(c.visuals.map(v=>v.kind))===JSON.stringify(input.chapter.visuals));return source?{...structuredClone(source),id:'generated-chapter',description:input.chapter.description}:chapterFromPlan(input.chapter,'generated-chapter');}
 };
}
