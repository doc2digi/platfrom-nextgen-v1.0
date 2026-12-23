import { useEffect, useState } from 'react';
import { gradeStructuredInteraction, shuffled, type StructuredInteraction, type StructuredResponse } from '../../../../../../../../packages/domain/src/project/structuredInteractions';
import type { InteractionContentProps } from './types';
import { InteractionShell } from './InteractionShell';

export function StructuredInteractionView({interaction,onComplete,onRetryAnswer}:InteractionContentProps & {interaction:StructuredInteraction}) {
  const [items,setItems]=useState(()=>{
    const rows=shuffled(interaction.items);
    // Never hand out the authored sequence as an already solved ordering task.
    return interaction.type==='ordering' && rows.every((row,i)=>row.id===interaction.items[i].id) ? [...rows.slice(1),rows[0]] : rows;
  });
  const [targets]=useState(()=>shuffled(interaction.targets || []));
  const [assignments,setAssignments]=useState<Record<string,string>>({});
  const [submitted,setSubmitted]=useState(false);
  const [imageFailed,setImageFailed]=useState(false);
  useEffect(()=>setImageFailed(false),[interaction.media?.url]);
  const ordering=interaction.type==='ordering';
  const diagram=interaction.type==='diagram-labeling';
  const response:StructuredResponse=ordering?{orderedItemIds:items.map(item=>item.id)}:{assignments};
  const correct=gradeStructuredInteraction(interaction,response);
  const ready=ordering || interaction.items.every(item=>Boolean(assignments[item.id]));
  const move=(index:number,offset:number)=>setItems(current=>{const rows=[...current];[rows[index],rows[index+offset]]=[rows[index+offset],rows[index]];return rows;});
  const title={'matching':'Matching','categorization':'Categorization','ordering':'Step ordering','diagram-labeling':'Diagram labeling'}[interaction.type];
  return <InteractionShell eyebrow={title} title={interaction.prompt} media={diagram?undefined:interaction.media} required={interaction.required} hint={ordering?'Arrange the steps using Move up and Move down.':diagram?'Assign a label to each numbered target. Each label is used once.':'Choose the correct target for every item.'} status={submitted?(correct?'correct':'incorrect'):'answering'} primaryLabel={submitted?'Continue':'Check answer'} primaryDisabled={!ready} onPrimary={submitted?()=>onComplete?.(correct,{...response,mediaTime:interaction.timestamp}):()=>setSubmitted(true)} secondaryLabel={submitted&&!correct?'Try again':undefined} onSecondary={()=>{onRetryAnswer?.(response);setSubmitted(false);}} feedback={<><strong>{correct?'Correct.':'Review your answer.'}</strong><p>{interaction.explanation||'Compare your choices with the correct arrangement below.'}</p>{!correct && <ul>{interaction.items.map((item,index)=><li key={item.id}>{ordering?`${index+1}. ${item.text}`:`${item.text} → ${interaction.targets.find(target=>target.id===item.targetId)?.text}`}</li>)}</ul>}</>}>
    {diagram && interaction.media && <figure className="space-y-2"><div className="relative">{!imageFailed && <img className="w-full rounded-xl" src={interaction.media.url} alt={interaction.media.description} referrerPolicy="no-referrer" onError={()=>setImageFailed(true)} />}{!imageFailed && interaction.targets.map((target,index)=><span key={target.id} aria-hidden="true" className="pointer-events-none absolute flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-orange-600 font-bold text-white" style={{left:`${Math.max(4,Math.min(96,target.x??50))}%`,top:`${Math.max(4,Math.min(96,target.y??50))}%`}}>{index+1}</span>)}</div><figcaption className="text-sm">{imageFailed?`Image unavailable. ${interaction.media.description}`:interaction.media.caption}</figcaption></figure>}
    <div className="space-y-3" aria-live={ordering?'polite':undefined}>{(diagram?interaction.targets:items).map((row,index)=>{
      if(ordering)return <div key={row.id} className="rounded-xl border border-slate-300 p-3"><p>{index+1}. {row.text}</p><div className="mt-2 flex gap-2"><button type="button" className="min-h-11 rounded-lg border px-3 disabled:opacity-40" disabled={submitted||index===0} aria-label={`Move ${row.text} up`} onClick={()=>move(index,-1)}>Move up</button><button type="button" className="min-h-11 rounded-lg border px-3 disabled:opacity-40" disabled={submitted||index===items.length-1} aria-label={`Move ${row.text} down`} onClick={()=>move(index,1)}>Move down</button></div></div>;
      if(diagram){const assigned=interaction.items.find(item=>assignments[item.id]===row.id)?.id||'';return <label key={row.id} className="block rounded-xl border border-slate-300 p-3">Target {index+1}: {row.text}<select className="mt-2 min-h-11 w-full rounded-lg border bg-white p-2 text-base" disabled={submitted} value={assigned} onChange={event=>setAssignments(current=>{const next={...current};for(const id of Object.keys(next))if(next[id]===row.id)delete next[id];if(event.target.value)next[event.target.value]=row.id;return next;})}><option value="">Choose label</option>{items.map(item=><option key={item.id} value={item.id}>{item.text}</option>)}</select></label>;}
      return <label key={row.id} className="block rounded-xl border border-slate-300 p-3">{row.text}<select className="mt-2 min-h-11 w-full rounded-lg border bg-white p-2 text-base" disabled={submitted} value={assignments[row.id]||''} onChange={event=>setAssignments(current=>({...current,[row.id]:event.target.value}))}><option value="">Choose {interaction.type==='categorization'?'category':'match'}</option>{targets.map(target=><option key={target.id} value={target.id} disabled={interaction.type==='matching'&&items.some(item=>item.id!==row.id&&assignments[item.id]===target.id)}>{target.text}</option>)}</select></label>;
    })}</div>
  </InteractionShell>;
}
