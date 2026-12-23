import { academyRequest } from '../academyRequest';
import type { InteractiveDraft,InteractiveDraftSummary,InteractiveDefinition,InteractiveCatalogueItem,LessonPlan,ChapterPlan,LearningChapter } from '../../../../packages/contracts/interactiveAsset';
import type { AssetRef,Visibility } from '../../../../packages/contracts/index';
import type { LearningAsset } from '../../../../packages/contracts/learningRuntime';
export type GenerationInput={subject:string;audience:string;title:string;objective:string;prompt:string};
export interface AssetClient {
 list():Promise<{items:InteractiveDraftSummary[];truncated:boolean}>;
 get(id:string):Promise<InteractiveDraft>;
 create(definition:InteractiveDefinition,notes:string):Promise<InteractiveDraft>;
 save(id:string,draftRevision:number,definition:InteractiveDefinition,notes:string):Promise<InteractiveDraft>;
 publish(id:string,draftRevision:number,visibility:Visibility):Promise<{ref:AssetRef;draft:InteractiveDraft}>;
 remove(id:string,draftRevision:number):Promise<void>;
 catalogue():Promise<{items:InteractiveCatalogueItem[];truncated:boolean}>;
 view(ref:AssetRef):Promise<LearningAsset>;
 plan(input:GenerationInput):Promise<LessonPlan>;
 generateChapter(input:GenerationInput & {chapter:ChapterPlan;existing?:LearningChapter}):Promise<LearningChapter>;
}
const req=(body:object)=>academyRequest('/api/learning-assets',body);
export const assetClient:AssetClient={
 list:()=>req({action:'list'}),
 get:id=>req({action:'get',id}),
 create:(definition,teacherNotes)=>req({action:'create',definition,teacherNotes}),
 save:(id,draftRevision,definition,teacherNotes)=>req({action:'save',id,draftRevision,definition,teacherNotes}),
 publish:(id,draftRevision,visibility)=>req({action:'publish',id,draftRevision,visibility}),
 async remove(id,draftRevision){await req({action:'delete',id,draftRevision});},
 catalogue:()=>req({action:'catalogue'}),
 async view({assetId:id,revision}){return (await req({action:'view',id,revision})).asset;},
 async plan(input){return (await req({action:'plan',...input})).plan;},
 async generateChapter(input){return (await req({action:'generateChapter',...input})).chapter;}
};
