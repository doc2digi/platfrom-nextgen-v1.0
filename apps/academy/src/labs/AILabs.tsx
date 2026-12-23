import { useEffect,useMemo,useState } from 'react';
import { ArrowLeft,ArrowRight,FlaskConical,Search,RefreshCw } from 'lucide-react';
import type { AssetRef } from '../../../../packages/contracts/index';
import { interactiveFormatLabel,type InteractiveCatalogueItem } from '../../../../packages/contracts/interactiveAsset';
import { assetClient,type AssetClient } from '../interactive-studio/assetClient';
import { PublishedInteractivePlayer } from '../interactive-studio/InteractivePlayer';
import '../interactive-studio/interactiveStudio.css';
const queryReference=():AssetRef|null=>{
 const p=new URLSearchParams(window.location.search),assetId=p.get('asset'),revision=Number(p.get('revision'));
 return assetId&&/^[a-f0-9-]{36}$/.test(assetId)&&Number.isSafeInteger(revision)&&revision>0?{assetId,revision}:null;
};
export default function AILabs({client=assetClient}:{client?:AssetClient}){
 const [items,setItems]=useState<InteractiveCatalogueItem[]>([]),[selected,setSelected]=useState<AssetRef|null>(queryReference),[loading,setLoading]=useState(true),[error,setError]=useState(''),[search,setSearch]=useState(''),[retry,setRetry]=useState(0);
 useEffect(()=>{let active=true;setLoading(true);setError('');client.catalogue().then(result=>{if(active)setItems(result.items);}).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[client,retry]);
 const visible=useMemo(()=>items.filter(a=>[a.title,a.subject,a.description,a.collection].join(' ').toLowerCase().includes(search.toLowerCase())),[items,search]);
 const item=items.find(a=>a.ref.assetId===selected?.assetId&&a.ref.revision===selected?.revision);
 function choose(ref:AssetRef|null){setSelected(ref);const path=ref?'/app/ai-labs?asset='+ref.assetId+'&revision='+ref.revision:'/app/ai-labs';window.history.replaceState(null,'',path);}
 return <main className="is-studio" aria-labelledby="ai-labs-title"><div className="is-library">
  <header className="is-library-heading"><div><span className="is-kicker">CogverseAI Academy</span><h1 id="ai-labs-title">AI Labs</h1><p>Published interactive learning assets</p></div>{selected&&<button onClick={()=>choose(null)}><ArrowLeft size={16}/> All labs</button>}</header>
  {selected?<section className="is-create-panel"><h2>{item?.title??'Interactive learning asset'}</h2>{item&&<p>{item.description}</p>}<PublishedInteractivePlayer reference={selected} client={client}/></section>:<>
   <div className="is-library-tools"><label className="is-search"><Search size={16}/><input aria-label="Search published labs" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search title, subject or collection"/></label></div>
   {loading?<p role="status">Loading published labs…</p>:error?<div className="is-alert" role="alert">{error}<button onClick={()=>setRetry(x=>x+1)}><RefreshCw size={15}/> Retry</button></div>:items.length===0?<section className="is-empty" aria-live="polite"><div className="is-empty-icon"><FlaskConical size={23}/></div><div><h2>No learning labs are published yet</h2><p>Published assets shared with you will appear here.</p></div></section>:<div className="is-grid">{visible.map(a=><button className="is-asset-card" key={a.ref.assetId} onClick={()=>choose(a.ref)}><div className="is-art" style={{display:'grid',placeItems:'center',background:'radial-gradient(ellipse,#3b2e6b,#151e37)',color:'#bfadff'}}><FlaskConical size={38}/></div><div className="is-card-content"><span className="is-badge">{interactiveFormatLabel[a.format]} · v{a.ref.revision}</span><h3>{a.title}</h3><p>{a.description}</p><span className="is-card-action">Open lab <ArrowRight size={15}/></span></div></button>)}{!visible.length&&<p>No matching labs.</p>}</div>}
  </>}
 </div></main>;
}
