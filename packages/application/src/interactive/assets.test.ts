import {describe,it,expect,vi} from 'vitest';
import {canReadItem,checkVisibility,draftOwned,publishDefinition,resolveInteractiveAsset,type InteractiveActor} from './assets';
import {flagshipAssets} from '../../../domain/src/interactive/flagship';
import type {AssetRevisionPort,PublishedAsset} from '../../../contracts/index';
const actor:InteractiveActor={uid:'teacher',workspaceId:'org:a',canRead:true,canCreate:true,canEdit:true,canPublish:true,canDelete:true,canShareInstitution:true,canSharePlatform:false};
const ref={assetId:'a1111111-1111-4111-8111-111111111111',revision:1};
const def=flagshipAssets[0].definition;
describe('interactive authorization and pinned revisions',()=>{
 it('denies unauthorized visibility and cross-workspace drafts',()=>{
  expect(()=>checkVisibility(actor,'platform')).toThrow();expect(checkVisibility(actor,'institution')).toBe('institution');
  expect(draftOwned(actor,{ownerId:actor.uid,workspaceId:'org:b'})).toBe(false);
  expect(canReadItem(actor,'other','org:a','private')).toBe(false);expect(canReadItem(actor,'other','org:b','institution')).toBe(false);expect(canReadItem(actor,'other','org:b','platform')).toBe(true);
  expect(()=>publishDefinition({...actor,canPublish:false},def,'private')).toThrow();
 });
 it('resolves exact private, institution and platform revisions without draft notes',async()=>{
  let asset:PublishedAsset={...publishDefinition(actor,def,'private'),ref};
  const port={getPublished:vi.fn(async()=>asset),publish:vi.fn()} as AssetRevisionPort;
  expect(await resolveInteractiveAsset(actor,ref,port)).toMatchObject({assetId:ref.assetId,revision:1});
  expect(await resolveInteractiveAsset({...actor,uid:'learner'},ref,port)).toBeNull();
  expect(await resolveInteractiveAsset(actor,{...ref,revision:2},port)).toBeNull();
  asset={...asset,visibility:'institution'};expect(await resolveInteractiveAsset({...actor,uid:'learner'},ref,port)).not.toBeNull();
  expect(await resolveInteractiveAsset({...actor,workspaceId:'org:b'},ref,port)).toBeNull();
  asset={...asset,visibility:'platform'};expect(await resolveInteractiveAsset({...actor,workspaceId:'org:b'},ref,port)).not.toBeNull();
  expect(await resolveInteractiveAsset({...actor,canRead:false},ref,port)).toBeNull();
 });
});
