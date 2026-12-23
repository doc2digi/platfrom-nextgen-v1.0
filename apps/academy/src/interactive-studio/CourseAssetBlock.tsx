import { useEffect,useState } from 'react';
import type { Block } from '../../../../packages/domain/src/course/courseModel';
import type { InteractiveCatalogueItem } from '../../../../packages/contracts/interactiveAsset';
import { assetClient } from './assetClient';
import { PublishedInteractivePlayer } from './InteractivePlayer';
export function pinnedReference(fields:Record<string,string>){
 const assetId=fields.assetId,revision=Number(fields.assetRevision);
 return /^[a-f0-9-]{36}$/.test(assetId??'')&&/^[1-9][0-9]*$/.test(fields.assetRevision??'')&&Number.isSafeInteger(revision)?{assetId,revision}:null;
}
export function CourseAssetBlock({block}:{block:Block}){
 const reference=pinnedReference(block.fields);
 return reference?<><h3>{block.fields.title}</h3><PublishedInteractivePlayer reference={reference}/></>:<p>Choose a published learning asset in the block settings.</p>;
}
export function CourseAssetFields({block,change}:{block:Block;change:(next:Block)=>void}){
 const [items,setItems]=useState<InteractiveCatalogueItem[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const current=pinnedReference(block.fields),value=current?current.assetId+':'+current.revision:'';
 useEffect(()=>{let active=true;assetClient.catalogue().then(result=>{if(active)setItems(result.items.filter(a=>a.visibility!=='private'));}).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[]);
 const exists=items.some(i=>i.ref.assetId+':'+i.ref.revision===value);
 return <><label>Published learning asset<select aria-label="Published learning asset" value={value} disabled={loading} onChange={e=>{const item=items.find(a=>a.ref.assetId+':'+a.ref.revision===e.target.value);if(item)change({...block,updatedAt:Date.now(),fields:{title:item.title,assetId:item.ref.assetId,assetRevision:String(item.ref.revision)}});}}><option value="">Choose a shared asset</option>{value&&!exists&&<option value={value}>{block.fields.title||'Pinned asset'} · v{current?.revision}</option>}{items.map(a=><option key={a.ref.assetId+':'+a.ref.revision} value={a.ref.assetId+':'+a.ref.revision}>{a.title} · v{a.ref.revision}</option>)}</select></label>{loading&&<p>Loading shared assets…</p>}{error&&<p role="alert">{error}</p>}<p>The selected revision is pinned. Publish an institution or platform-shared asset in Interactive Studio before inserting it. Existing revision references are preserved.</p><a href="/app/interactive-studio" target="_blank" rel="noreferrer">Open Interactive Studio</a></>;
}
