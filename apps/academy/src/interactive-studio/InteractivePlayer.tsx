import { useEffect,useMemo,useState } from 'react';
import type { LearningAsset,LearningMode } from '../../../../packages/contracts/learningRuntime';
import type { AssetRef } from '../../../../packages/contracts/index';
import type { InteractiveDefinition } from '../../../../packages/contracts/interactiveAsset';
import { interactiveEnvelope } from '../../../../packages/contracts/interactiveAsset';
import { validateInteractiveDefinition } from '../../../../packages/domain/src/interactive/validation';
import { RuntimeHost,type RuntimeView } from '../../../../packages/runtimes/learning/src/runtime/RuntimeHost';
import { RuntimeRegistry } from '../../../../packages/runtimes/learning/src/runtime/registry';
import { registerInteractive } from '../../../../packages/runtimes/learning/src/runtime/interactive/register';
import { assetClient,type AssetClient } from './assetClient';

const registry=registerInteractive(new RuntimeRegistry<RuntimeView>());
export function InteractivePlayer({definition,refValue,mode='independent',seekTo}:{definition:InteractiveDefinition;refValue?:AssetRef;mode?:LearningMode;seekTo?:number}){
 const asset=useMemo(()=>interactiveEnvelope(refValue??{assetId:'author-preview',revision:1},definition),[definition,refValue?.assetId,refValue?.revision]);
 return <RuntimeHost asset={asset} registry={registry} mode={mode} chrome="embedded" previewSeek={seekTo}/>;
}
export function PublishedInteractivePlayer({reference,client=assetClient}:{reference:AssetRef;client?:AssetClient}){
 const [loaded,setLoaded]=useState<{key:string;asset:LearningAsset}|null>(null),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 const key=reference.assetId+':'+reference.revision;
 useEffect(()=>{let cancelled=false;setError('');setLoaded(null);
  client.view(reference).then(asset=>{if(asset.kind!=='interactive'||asset.schemaVersion!=='2'||asset.assetId!==reference.assetId||asset.revision!==reference.revision)throw Error('Unexpected asset revision.');validateInteractiveDefinition(asset.content);if(!cancelled)setLoaded({key,asset});}).catch(e=>{if(!cancelled)setError(e instanceof Error?e.message:'Unable to load this learning asset.');});
  return()=>{cancelled=true;};
 },[key,client,retry]);
 if(error)return <div role="alert"><p>{error}</p><button type="button" onClick={()=>setRetry(n=>n+1)}>Retry</button></div>;
 if(!loaded||loaded.key!==key)return <p role="status">Loading learning asset…</p>;
 return <RuntimeHost asset={loaded.asset} registry={registry} mode="independent" chrome="embedded"/>;
}
