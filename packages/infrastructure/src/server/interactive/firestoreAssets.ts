import type { Firestore,DocumentData } from 'firebase-admin/firestore';
import type { AssetRef,AssetRevisionPort,PublishAssetRevision,PublishedAsset,Visibility } from '../../../../contracts/index';
import { summarizeInteractive,type InteractiveDraft,type InteractiveCatalogueItem,type InteractiveDefinition } from '../../../../contracts/interactiveAsset';
import { validateInteractiveDefinition,validateTeacherNotes } from '../../../../domain/src/interactive/validation';
import { canReadItem,catalogueItem,draftOwned,publishDefinition,validAssetId,validRevision,type InteractiveActor } from '../../../../application/src/interactive/assets';

const collection='academyLearningJourneys';
const fail=(status:number,message:string):never=>{throw Object.assign(Error(message),{status});};
function id(value:unknown):string {if(!validAssetId(value))return fail(400,'Invalid asset identifier.');return value;}
function rev(value:unknown):number {if(!validRevision(value))return fail(400,'Invalid asset revision.');return value;}
function viewDraft(assetId:string,v:DocumentData):InteractiveDraft{
 return {id:assetId,draftRevision:v.draftRevision,publishedRevision:v.latestRevision??null,visibility:v.visibility??'private',updatedAt:v.updatedAt,
  definition:validateInteractiveDefinition(JSON.parse(v.draft)),teacherNotes:validateTeacherNotes(v.teacherNotes)};
}
export class FirestoreInteractiveAssets implements AssetRevisionPort{
 constructor(private db:Firestore,private actor:InteractiveActor,private expectedDraft?:number){}
 private col(){return this.db.collection(collection);}
 private ref(assetId:string){return this.col().doc(id(assetId));}
 async getPublished(ref:AssetRef):Promise<PublishedAsset|null>{
  if(!validAssetId(ref.assetId)||!validRevision(ref.revision))return null;
  const snapshot=await this.ref(ref.assetId).collection('revisions').doc(String(ref.revision)).get();
  const v=snapshot.data();if(!v)return null;
  if(v.kind!=='interactive'||v.schemaVersion!=='2'||v.ref?.assetId!==ref.assetId||v.ref?.revision!==ref.revision||!['private','institution','platform'].includes(v.visibility))return null;
  return {ref,kind:'interactive',schemaVersion:'2',ownerId:v.ownerId,workspaceId:v.workspaceId,visibility:v.visibility,
   capabilities:v.capabilities,dependencies:[],definition:validateInteractiveDefinition(JSON.parse(v.definition))};
 }
 async listDrafts(){
  if(!this.actor.canEdit)fail(403,'Author permission required.');
  const result=await this.col().where('ownerId','==',this.actor.uid).limit(201).get();
  return {items:result.docs.filter(d=>d.data().schemaVersion==='2'&&draftOwned(this.actor,d.data() as {ownerId:string;workspaceId:string})).slice(0,200).map(d=>{const {definition,teacherNotes,...summary}=viewDraft(d.id,d.data());return {...summary,definition:summarizeInteractive(definition)};}).sort((a,b)=>b.updatedAt-a.updatedAt),truncated:result.size>200};
 }
 async getDraft(assetId:string){
  if(!this.actor.canEdit)fail(403,'Author permission required.');
  const snapshot=await this.ref(assetId).get(),v=snapshot.data();
  if(!v||v.schemaVersion!=='2'||!draftOwned(this.actor,v as {ownerId:string;workspaceId:string}))fail(404,'Draft not found.');
  return viewDraft(assetId,v!);
 }
 async create(assetId:string,definition:unknown,teacherNotes:unknown){
  if(!this.actor.canCreate)fail(403,'Author permission required.');
  const def=validateInteractiveDefinition(definition),notes=validateTeacherNotes(teacherNotes),updatedAt=Date.now();
  await this.ref(assetId).create({schemaVersion:'2',ownerId:this.actor.uid,workspaceId:this.actor.workspaceId,draft:JSON.stringify(def),teacherNotes:notes,draftRevision:1,latestRevision:null,visibility:'private',updatedAt});
  return {id:assetId,draftRevision:1,publishedRevision:null,visibility:'private' as const,definition:def,teacherNotes:notes,updatedAt};
 }
 async save(assetId:string,expected:unknown,definition:unknown,teacherNotes:unknown){
  if(!this.actor.canEdit)fail(403,'Author permission required.');
  const revision=rev(expected), def=validateInteractiveDefinition(definition),notes=validateTeacherNotes(teacherNotes),ref=this.ref(assetId);
  return this.db.runTransaction(async tx=>{
   const v=(await tx.get(ref)).data();
   if(!v||v.schemaVersion!=='2'||!draftOwned(this.actor,v as {ownerId:string;workspaceId:string}))fail(404,'Draft not found.');
   if(v!.draftRevision!==revision)fail(409,'This draft changed elsewhere. Reopen it before saving.');
   const updatedAt=Date.now();
   tx.update(ref,{draft:JSON.stringify(def),teacherNotes:notes,draftRevision:revision+1,updatedAt});
   return viewDraft(assetId,{...v,draft:JSON.stringify(def),teacherNotes:notes,draftRevision:revision+1,updatedAt});
  });
 }
 async deleteDraft(assetId:string,expected:unknown){
  if(!this.actor.canDelete)fail(403,'Delete permission required.');
  const ref=this.ref(assetId),revision=rev(expected);
  await this.db.runTransaction(async tx=>{
   const v=(await tx.get(ref)).data();
   if(!v||v.schemaVersion!=='2'||!draftOwned(this.actor,v as {ownerId:string;workspaceId:string}))fail(404,'Draft not found.');
   if(v!.draftRevision!==revision)fail(409,'This draft changed elsewhere.');
   if(v!.latestRevision!==null)fail(409,'Published assets cannot be deleted because other content may pin their revisions.');
   tx.delete(ref);
  });
 }
 async publish(input:PublishAssetRevision):Promise<PublishedAsset>{
  if(!this.actor.canPublish||input.asset.ownerId!==this.actor.uid||input.asset.workspaceId!==this.actor.workspaceId)fail(403,'Publishing permission required.');
  const ref=this.ref(input.assetId);
  return this.db.runTransaction(async tx=>{
   const v=(await tx.get(ref)).data();
   if(!v||v.schemaVersion!=='2'||!draftOwned(this.actor,v as {ownerId:string;workspaceId:string}))fail(404,'Draft not found.');
   if(v!.draftRevision!==this.expectedDraft||v!.latestRevision!==input.expectedRevision)fail(409,'A newer draft or publication exists. Reopen before publishing.');
   const current=publishDefinition(this.actor,JSON.parse(v!.draft),input.asset.visibility);
   if(JSON.stringify(current.definition)!==JSON.stringify(input.asset.definition))fail(409,'The saved draft changed. Reopen before publishing.');
   const next=(input.expectedRevision??0)+1;
   const asset:PublishedAsset={...current,ref:{assetId:input.assetId,revision:next}};
   // Append-only revision; no teacher notes in the immutable learner payload.
   tx.create(ref.collection('revisions').doc(String(next)),{...asset,definition:JSON.stringify(current.definition),publishedAt:Date.now()});
   tx.update(ref,{latestRevision:next,draftRevision:v!.draftRevision+1,visibility:current.visibility,publishedItem:catalogueItem(asset,current.definition),updatedAt:Date.now()});
   return asset;
  });
 }
 async catalogue():Promise<{items:InteractiveCatalogueItem[];truncated:boolean}>{
  if(!this.actor.canRead)fail(403,'Learner permission required.');
  // Separate single-field queries avoid cross-tenant result leakage and composite indexes.
  const [workspace,platform]=await Promise.all([this.col().where('workspaceId','==',this.actor.workspaceId).limit(201).get(),this.col().where('visibility','==','platform').limit(201).get()]);
  const map=new Map<string,InteractiveCatalogueItem>();
  for(const doc of [...workspace.docs,...platform.docs]){
   const v=doc.data(),item=v.publishedItem as InteractiveCatalogueItem|undefined;
   if(v.schemaVersion==='2'&&item&&validRevision(v.latestRevision)&&item.ref?.assetId===doc.id&&item.ref.revision===v.latestRevision&&item.visibility===v.visibility&&canReadItem(this.actor,v.ownerId,v.workspaceId,v.visibility as Visibility))map.set(doc.id,item);
  }
  return {items:[...map.values()].sort((a,b)=>a.title.localeCompare(b.title)).slice(0,200),truncated:workspace.size>200||platform.size>200||map.size>200};
 }
}
