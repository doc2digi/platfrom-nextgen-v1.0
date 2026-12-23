import { useEffect, useState } from 'react';
import { interactionMediaError, type InteractionMedia } from '../../../../../../../../packages/domain/src/project/interactionMedia';
import type { MistakeHotspot } from '../../../../../../../../packages/domain/src/project/types';

export function MistakeImage({media,spots,selected,submitted,onToggle}:{media:InteractionMedia;spots:MistakeHotspot[];selected:string[];submitted:boolean;onToggle:(id:string)=>void}) {
  const [failed,setFailed]=useState(false);
  useEffect(()=>setFailed(false),[media.url]);
  const label=(spot:MistakeHotspot,index:number)=>`Region ${index + 1}: ${spot.label || 'Marked area'}`;
  const style=(spot:MistakeHotspot)=>selected.includes(spot.id) ? 'bg-orange-600 text-white ring-2 ring-white' : 'bg-slate-900 text-white ring-2 ring-white';
  const unavailable=failed || interactionMediaError(media,true);
  return <figure className="space-y-3">
    <div role="group" aria-label="Image mistake regions" className="relative overflow-hidden rounded-xl border border-slate-300">
      {unavailable ? <div className="space-y-2 bg-amber-50 p-3 text-sm text-amber-950"><p>Image unavailable. {media.description}</p>{spots.map((spot,index)=><button key={spot.id} type="button" disabled={submitted} aria-pressed={selected.includes(spot.id)} onClick={()=>onToggle(spot.id)} className={`block min-h-11 w-full rounded-lg px-3 py-2 text-left ${style(spot)}`}>{label(spot,index)}</button>)}</div> : <>
        <img src={media.url} alt={media.description} referrerPolicy="no-referrer" onError={()=>setFailed(true)} className="block h-auto w-full" />
        {spots.map((spot,index)=><button key={spot.id} type="button" aria-label={label(spot,index)} title={label(spot,index)} disabled={submitted} aria-pressed={selected.includes(spot.id)} onClick={()=>onToggle(spot.id)} className={`absolute flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-sm font-bold shadow focus-visible:outline focus-visible:outline-4 focus-visible:outline-orange-500 ${style(spot)}`} style={{left:`clamp(22px, ${spot.x}%, calc(100% - 22px))`,top:`clamp(22px, ${spot.y}%, calc(100% - 22px))`}}>{index + 1}</button>)}
      </>}
    </div>
    {media.caption && <figcaption className="text-xs opacity-80">{media.caption}</figcaption>}
    {!unavailable && <ul className="space-y-1 text-xs opacity-80">{spots.map((spot,index)=><li key={spot.id}>{label(spot,index)}</li>)}</ul>}
  </figure>;
}
