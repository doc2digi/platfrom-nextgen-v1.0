import {useMemo,useState} from 'react';
import {Search,X,ArrowRight,Layers3} from 'lucide-react';
import {learningModels,visualKinds,type InteractiveDefinition,type VisualKind} from '../../../../packages/contracts/interactiveAsset';
import {visualRegistry,visualCategories,visualCategory,modelFor,modelLabels,modelDescription,modelLimit} from '../../../../packages/domain/src/interactive/registry';
import {chapterFromPlan,draftFromChapters} from '../../../../packages/domain/src/interactive/flagship';
import {InteractivePlayer} from './InteractivePlayer';

export function VisualOptions({filter=''}:{filter?:string}){
 const q=filter.trim().toLowerCase();
 return <>{visualCategories.map(category=>{const items=visualKinds.filter(v=>visualCategory(v)===category&&(!q||[v,visualRegistry[v].label,visualRegistry[v].description,category].join(' ').toLowerCase().includes(q)));return items.length?<optgroup key={category} label={category}>{items.map(v=><option key={v} value={v}>{visualRegistry[v].label}</option>)}</optgroup>:null;})}</>;
}
export default function RegistryBrowser({onClose,onUse}:{onClose:()=>void;onUse:(d:InteractiveDefinition)=>void}){
 const [category,setCategory]=useState('All'),[search,setSearch]=useState(''),[selected,setSelected]=useState<VisualKind>('regression-fit');
 const items=visualKinds.filter(v=>(category==='All'||visualCategory(v)===category)&&[v,visualRegistry[v].label,visualRegistry[v].description,modelFor(v)?modelLabels[modelFor(v)!]:''].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
 const visual=visualRegistry[selected],model=modelFor(selected);
 const def=useMemo(()=>{const v=visualRegistry[selected],cat=visualCategory(selected);return draftFromChapters(v.label,v.description,cat==='Mathematics'||cat==='Physics'?cat:'AI & Computer Science','General learners',v.description,[chapterFromPlan({title:v.label,description:v.description,visuals:[selected]},'registry-preview')]);},[selected]);
 return <div className="is-modal-backdrop"><section className="is-modal p032-registry" role="dialog" aria-modal="true" aria-label="Visualization registry"><div className="is-modal-head"><div><span className="is-kicker">Reviewed building blocks</span><h2>Visualization Registry</h2><p className="is-muted">{learningModels.length} models · {visualKinds.length} visualizations · no code or bindings required</p></div><button aria-label="Close registry" onClick={onClose}><X size={20}/></button></div>
 <div className="p032-registry-grid"><aside><label className="is-search"><Search size={16}/><input aria-label="Search visualizations" placeholder="Search visualizations…" value={search} onChange={e=>setSearch(e.target.value)}/></label><label className="is-field"><span>Subject area</span><select value={category} onChange={e=>setCategory(e.target.value)}><option>All</option>{visualCategories.map(c=><option key={c}>{c}</option>)}</select></label><div className="p032-registry-list">{items.map(v=><button key={v} className={selected===v?'active':''} onClick={()=>setSelected(v)}><span><b>{visualRegistry[v].label}</b><small>{visualCategory(v)}</small></span><ArrowRight size={14}/></button>)}{!items.length&&<p className="is-muted">No matching visualizations.</p>}</div></aside>
 <section className="p032-registry-preview"><div><span className="is-badge">{visualCategory(selected)}</span><h3>{visual.label}</h3><p>{visual.description}</p>{model&&<div className="p032-model-info"><Layers3 size={18}/><div><b>{modelLabels[model]}</b><p>{modelDescription(model)}</p><small>{modelLimit(model)}</small></div></div>}</div><InteractivePlayer key={selected} definition={def}/><button className="is-primary" onClick={()=>onUse(def)}>Create journey with this visualization <ArrowRight size={16}/></button></section></div>
 </section></div>;
}
