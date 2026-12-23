import {describe,it,expect} from 'vitest';
import type {Firestore} from 'firebase-admin/firestore';
import {FirestoreInteractiveAssets} from './firestoreAssets';
import {publishDefinition,resolveInteractiveAsset,type InteractiveActor} from '../../../../application/src/interactive/assets';
import {flagshipAssets} from '../../../../domain/src/interactive/flagship';
const actor:InteractiveActor={uid:'teacher',workspaceId:'org:a',canRead:true,canCreate:true,canEdit:true,canPublish:true,canDelete:true,canShareInstitution:true,canSharePlatform:false};
const id='a1111111-1111-4111-8111-111111111111',definition=flagshipAssets[0].definition;
type Data=Record<string,any>;
/** In-memory Firestore port double, not an emulator or concurrency guarantee. */
function fakeFirestore(){
 const records=new Map<string,Data>();
 function doc(path:string):any{return {path,collection:(name:string)=>col(path+'/'+name),get:async()=>({data:()=>structuredClone(records.get(path))}),create:async(v:Data)=>{if(records.has(path))throw Error('already exists');records.set(path,structuredClone(v));}};}
 function col(path:string):any{return {doc:(id:string)=>doc(path+'/'+id),where:(field:string,_op:string,value:string)=>({limit:(n:number)=>({get:async()=>{const docs=[...records].filter(([k,v])=>k.startsWith(path+'/')&&k.split('/').length===path.split('/').length+1&&v[field]===value).slice(0,n).map(([k,v])=>({id:k.split('/').at(-1),data:()=>structuredClone(v)}));return {docs,size:docs.length};}})})};}
 const db={collection:col,runTransaction:async(fn:(tx:any)=>Promise<unknown>)=>{
  const pending:(()=>void)[]=[];const result=await fn({get:(ref:any)=>ref.get(),create:(ref:any,v:Data)=>{if(records.has(ref.path))throw Error('already exists');pending.push(()=>records.set(ref.path,structuredClone(v)));},update:(ref:any,v:Data)=>pending.push(()=>records.set(ref.path,{...records.get(ref.path),...structuredClone(v)})),delete:(ref:any)=>pending.push(()=>records.delete(ref.path))});
  pending.forEach(f=>f());return result;
 }};
 return {db:db as unknown as Firestore,records};
}
describe('interactive Firestore repository contract',()=>{
 it('leaves schema 1 records untouched and excludes them from the fresh catalogue',async()=>{
  const {db,records}=fakeFirestore(),repo=new FirestoreInteractiveAssets(db,actor);
  const path='academyLearningAssets/'+id;
  const legacy={ownerId:actor.uid,workspaceId:actor.workspaceId,draftRevision:1,latestRevision:1,draft:'{"schemaVersion":"1"}',visibility:'institution',publishedItem:{ref:{assetId:id,revision:1},visibility:'institution'}};
  records.set(path,legacy);records.set(path+'/revisions/1',{kind:'interactive',schemaVersion:'1',ref:{assetId:id,revision:1}});
  expect((await repo.listDrafts()).items).toEqual([]);expect((await repo.catalogue()).items).toEqual([]);
  await expect(repo.getDraft(id)).rejects.toMatchObject({status:404});
  await expect(repo.save(id,1,definition,'')).rejects.toMatchObject({status:404});
  await expect(repo.deleteDraft(id,1)).rejects.toMatchObject({status:404});
  expect(await repo.getPublished({assetId:id,revision:1})).toBeNull();expect(records.get(path)).toEqual(legacy);
 });
 it('pins immutable revisions and excludes teacher notes',async()=>{
  const {db,records}=fakeFirestore();const repo=new FirestoreInteractiveAssets(db,actor);
  const draft=await repo.create(id,definition,'PRIVATE NOTES');
  const first=await new FirestoreInteractiveAssets(db,actor,draft.draftRevision).publish({assetId:id,expectedRevision:null,asset:publishDefinition(actor,draft.definition,'institution')});
  const current=await repo.getDraft(id),changed={...definition,title:'Second revision'};
  const saved=await repo.save(id,current.draftRevision,changed,'NEW PRIVATE NOTES');
  const second=await new FirestoreInteractiveAssets(db,actor,saved.draftRevision).publish({assetId:id,expectedRevision:1,asset:publishDefinition(actor,changed,'private')});
  expect(first.ref.revision).toBe(1);expect(second.ref.revision).toBe(2);
  expect((await repo.getPublished(first.ref))?.definition).toMatchObject({title:definition.title});
  expect((await repo.getPublished(second.ref))?.definition).toMatchObject({title:'Second revision'});
  expect(JSON.stringify([...records].filter(([path])=>path.includes('/revisions/')))).not.toContain('PRIVATE NOTES');
  const learner={...actor,uid:'learner'};expect(await resolveInteractiveAsset(learner,first.ref,repo)).not.toBeNull();expect(await resolveInteractiveAsset(learner,second.ref,repo)).toBeNull();
  expect((await new FirestoreInteractiveAssets(db,learner).catalogue()).items).toEqual([]);
 });
 it('rejects stale draft writes and publication attempts, cross-workspace access, and deleting a publication',async()=>{
  const {db}=fakeFirestore();const repo=new FirestoreInteractiveAssets(db,actor);
  await repo.create(id,definition,'');const saved=await repo.save(id,1,definition,'notes');
  await expect(repo.save(id,1,definition,'')).rejects.toMatchObject({status:409});
  await expect(new FirestoreInteractiveAssets(db,actor,1).publish({assetId:id,expectedRevision:null,asset:publishDefinition(actor,definition,'private')})).rejects.toMatchObject({status:409});
  await expect(new FirestoreInteractiveAssets(db,{...actor,workspaceId:'org:b'}).getDraft(id)).rejects.toMatchObject({status:404});
  await new FirestoreInteractiveAssets(db,actor,saved.draftRevision).publish({assetId:id,expectedRevision:null,asset:publishDefinition(actor,definition,'private')});
  await expect(repo.deleteDraft(id,3)).rejects.toMatchObject({status:409});
 });
});
