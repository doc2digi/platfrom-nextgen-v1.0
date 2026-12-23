import type { Express } from 'express';
import { randomUUID } from 'node:crypto';
import { adminFirestore } from '../../packages/infrastructure/src/server/firebaseRuntime';
import { authenticateServerUser,type AuthenticatedRequest } from '../../packages/infrastructure/src/server/rbacMiddleware';
import { academyAccess } from './accessPolicy';
import { FirestoreInteractiveAssets } from '../../packages/infrastructure/src/server/interactive/firestoreAssets';
import { type InteractiveActor,publishDefinition,resolveInteractiveAsset,validAssetId,validRevision } from '../../packages/application/src/interactive/assets';
import { validateChapter,validatePlan } from '../../packages/domain/src/interactive/validation';
import {visualKinds} from '../../packages/contracts/interactiveAsset';
import { chapterFromPlan,flagshipAssets,planFromDefinition } from '../../packages/domain/src/interactive/flagship';
import { verifyAIAppCheck } from '../../packages/infrastructure/src/server/aiAppCheck';
import { AIProtectionError } from '../../packages/infrastructure/src/server/aiProtection';
import { consumeSharedRateLimit } from '../../packages/infrastructure/src/server/aiSharedStore';
import { generateStudioJson } from '../../packages/infrastructure/src/server/interactive/authoringProvider';
import { generationRegistry,generationModelSettings } from '../../packages/domain/src/interactive/registry';

function actorFor(req:AuthenticatedRequest):InteractiveActor|null {
 const principal=req.accountResolution,user=req.user;
 if(!principal||!user)return null;
 const access=academyAccess(principal.role,principal.orgId);
 if(!access)return null;
 const permissions=access.permissions;
 return {uid:user.uid,workspaceId:access.scope==='organization'?'org:'+principal.orgId:access.scope==='platform'?'platform':'personal:'+user.uid,
  canRead:permissions.canUseLearnerMode,canCreate:permissions.canCreateLessons,canEdit:permissions.canEditLessons,canPublish:permissions.canPublishLessons,canDelete:permissions.canDeleteLessons,
  canShareInstitution:access.scope==='organization'&&permissions.canPublishLessons,canSharePlatform:permissions.canManagePlatform};
}
const bounded=(v:unknown,max:number):v is string=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
export function registerInteractiveAssets(app:Express){
 app.post('/api/learning-assets',authenticateServerUser,async(req:AuthenticatedRequest,res)=>{
  res.set('Cache-Control','private, no-store');
  const actor=actorFor(req);
  if(!actor)return res.status(403).json({message:'Active Academy access is required.'});
  const {action,id,draftRevision,definition,teacherNotes,visibility,revision}=req.body??{};
  const repository=new FirestoreInteractiveAssets(adminFirestore,actor,validRevision(draftRevision)?draftRevision:undefined);
  try{
   if(action==='catalogue')return res.json(await repository.catalogue());
   if(action==='view'){
    if(!validAssetId(id)||!validRevision(revision))return res.status(400).json({message:'An exact asset revision is required.'});
    const asset=await resolveInteractiveAsset(actor,{assetId:id,revision},repository);
    return asset?res.json({asset}):res.status(404).json({message:'This revision is not available in your workspace.'});
   }
   if(action==='list')return res.json(await repository.listDrafts());
   if(action==='get')return res.json(await repository.getDraft(id));
   if(action==='create')return res.status(201).json(await repository.create(randomUUID(),definition,teacherNotes));
   if(action==='save')return res.json(await repository.save(id,draftRevision,definition,teacherNotes));
   if(action==='delete'){await repository.deleteDraft(id,draftRevision);return res.json({ok:true});}
   if(action==='publish'){
    if(!validAssetId(id)||!validRevision(draftRevision))return res.status(400).json({message:'Save your draft before publishing.'});
    const draft=await repository.getDraft(id);
    if(draft.draftRevision!==draftRevision)return res.status(409).json({message:'Draft changed. Reopen it before publishing.'});
    const asset=await repository.publish({assetId:id,expectedRevision:draft.publishedRevision,asset:publishDefinition(actor,draft.definition,visibility)});
    return res.json({ref:asset.ref,draft:await repository.getDraft(id)});
   }
   if(action==='plan'||action==='generateChapter'){
    if(!actor.canCreate)return res.status(403).json({message:'Creator access required.'});
    const {subject,audience,prompt,title,objective,chapter,existing}=req.body;
    if(!bounded(subject,100)||!bounded(audience,100)||!bounded(prompt,2500)||!bounded(title,120)||!bounded(objective,500))return res.status(400).json({message:'Enter a topic, subject, audience and learning objective.'});
    await verifyAIAppCheck(req);
    if(!await consumeSharedRateLimit('interactive-studio:'+actor.uid,12))return res.status(429).json({message:'Generation limit reached. Try again in a minute.'});
    const request=action==='generateChapter'?validatePlan({title,description:objective,chapters:[chapter]}).chapters[0]:undefined;
    const current=existing===undefined?undefined:validateChapter(existing);
    const starter=request?chapterFromPlan(request,'generated-chapter'):undefined;
    const context=JSON.stringify({instruction:action==='plan'
     ? 'Propose 3–10 useful learning chapters; each chapter is a meaningful teaching step. Return JSON matching the example (title, description, chapters of title, description, visuals). Optionally include models, an object of model IDs actually used in the plan mapped to partial starting settings ONLY from the supplied teacher-editable fields; omit internal counters and unspecified settings. Use meaningful registered visual kinds aligned to the topic, not arbitrary new visual names. Reuse multiple views of the same model across chapters so learner state persists. For unsupported subjects use diagram or explanation without a simulation; never pretend unrelated models work. For sentence journey use sentence-input, token-strip, token-vectors, token-attention, token-generation. For junior classifier use fruit-label, fruit-train, fruit-test, fruit-feedback. Avoid svg-story in plans unless specifically requested. Each chapter should have a meaningful learning goal.'
     : 'Generate one educational chapter matching the starter JSON shape. Keep the exact requested visual kinds/order and chapter ID; you may improve visible title, description, visual labels, durations and add a formative check (question, options, correct zero-based, feedback). For diagram supply 2–6 short step labels. For svg-story use only the supplied validated declarative SVG geometry shape. No executable code, HTML, arbitrary formulas, bindings, new models, private notes or trusted grading. Mark all simulated data as illustrative. Keep explanations accessible and accurate. If refining, modify only this chapter, not the rest of the lesson.',
     topic:{subject,audience,prompt,title,objective},allowedVisualKinds:visualKinds,registry:action==='plan'?generationRegistry():generationRegistry().filter(v=>request?.visuals.includes(v.kind as typeof visualKinds[number])),...(action==='plan'?{modelSettings:generationModelSettings()}:{}),example:action==='plan'?planFromDefinition(flagshipAssets[0].definition):starter,requestedChapter:request,current});
    if(context.length>45000)return res.status(413).json({message:'This chapter is too large for AI refinement.'});
    const parsed=await generateStudioJson(actor.uid,context);
    if(action==='plan')return res.json({plan:validatePlan(parsed)});
    const generated=validateChapter(parsed);
    if(generated.id!==starter!.id||JSON.stringify(generated.visuals.map(v=>v.kind))!==JSON.stringify(request!.visuals))throw Error('Invalid generated chapter visual selection.');
    return res.json({chapter:generated});
   }
   return res.status(400).json({message:'Unknown learning asset action.'});
  }catch(error){
   if(error instanceof AIProtectionError)return res.status(error.status).json({message:error.message});
   const status=(error as {status?:number})?.status;
   if(status&&[400,403,404,409,413,422,429,503].includes(status))return res.status(status).json({message:(error as Error).message});
   if(action==='plan'||action==='generateChapter')return res.status(422).json({message:'AI could not produce a valid asset. Try a narrower learning objective or create a starter. No asset was saved.'});
   if(error instanceof Error&&/^(Invalid|Unsupported|Asset JSON|Add a story|Add at least|Every chapter|Limit an asset|A simulation|Choose Interactive|Unknown experiment|Experiment input)/.test(error.message))return res.status(422).json({message:error.message});
   return res.status(503).json({message:'Learning asset service unavailable. Try again.'});
  }
 });
}
