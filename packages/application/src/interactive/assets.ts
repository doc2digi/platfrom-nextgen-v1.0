import { getWorkspacePublishedAsset,type AssetRef,type AssetRevisionPort,type Capability,type PublishedAsset,type Visibility,type WorkspaceAuthorizationPort } from '../../../contracts/index';
import { interactivePublishedEnvelope,type InteractiveCatalogueItem,type InteractiveDefinition } from '../../../contracts/interactiveAsset';
import { validateInteractiveDefinition } from '../../../domain/src/interactive/validation';

export interface InteractiveActor {
 uid:string;
 workspaceId:string;
 canRead:boolean;
 canCreate:boolean;
 canEdit:boolean;
 canPublish:boolean;
 canDelete:boolean;
 canShareInstitution:boolean;
 canSharePlatform:boolean;
}
export const validAssetId=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v);
export const validRevision=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=1;
export function authorizationFor(actor:InteractiveActor):WorkspaceAuthorizationPort{
 return {async isAllowed(uid,workspace,permission){
  if(uid!==actor.uid||workspace!==actor.workspaceId)return false;
  return ({'read-asset':actor.canRead,'create-asset':actor.canCreate,'edit-draft':actor.canEdit,'publish-asset':actor.canPublish,'delete-draft':actor.canDelete})[permission]??false;
 }};
}
export function canReadItem(actor:InteractiveActor,ownerId:string,workspaceId:string,visibility:Visibility){
 return actor.canRead&&(visibility==='platform'||(workspaceId===actor.workspaceId&&(visibility==='institution'||visibility==='private'&&ownerId===actor.uid)));
}
export function checkVisibility(actor:InteractiveActor,value:unknown):Visibility{
 if(value==='private')return value;
 if(value==='institution'&&actor.canShareInstitution)return value;
 if(value==='platform'&&actor.canSharePlatform)return value;
 throw Object.assign(Error('This visibility is not permitted in your workspace.'),{status:403});
}
export function draftOwned(actor:InteractiveActor,value:{ownerId:string;workspaceId:string}|undefined){
 return Boolean(value&&value.ownerId===actor.uid&&value.workspaceId===actor.workspaceId);
}
export function publishDefinition(actor:InteractiveActor,definition:unknown,visibility:unknown){
 if(!actor.canPublish)throw Object.assign(Error('Publishing permission required.'),{status:403});
 const def=validateInteractiveDefinition(definition);
 const capabilities:Capability[]=['offline'];
 capabilities.push('playback','seek');
 if(Object.keys(def.models).length||def.chapters.some(c=>c.check))capabilities.push('interaction');
 return {kind:'interactive' as const,schemaVersion:'2',ownerId:actor.uid,workspaceId:actor.workspaceId,
  visibility:checkVisibility(actor,visibility),capabilities,dependencies:[],definition:def};
}
export async function resolveInteractiveAsset(actor:InteractiveActor,ref:AssetRef,assets:AssetRevisionPort){
 if(!validAssetId(ref.assetId)||!validRevision(ref.revision))return null;
 const published=await getWorkspacePublishedAsset(actor.uid,actor.workspaceId,ref,authorizationFor(actor),assets);
 if(!published||published.kind!=='interactive'||published.schemaVersion!=='2')return null;
 return interactivePublishedEnvelope(published,validateInteractiveDefinition(published.definition));
}
export function catalogueItem(asset:PublishedAsset,definition:InteractiveDefinition):InteractiveCatalogueItem{
 return {ref:asset.ref,title:definition.title,description:definition.description,subject:definition.subject,format:definition.format,
  collection:definition.collection,visibility:asset.visibility};
}
