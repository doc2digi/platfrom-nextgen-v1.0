import { useEffect, useRef, useState } from 'react';
import { interactionMediaError, type InteractionMedia } from '../../../../../../../../packages/domain/src/project/interactionMedia';

export function InteractionMediaView({media,compact=false}:{media?:InteractionMedia;compact?:boolean}) {
  const [failed,setFailed]=useState(false);
  const playback=useRef<HTMLMediaElement | null>(null);
  const invalid=media ? interactionMediaError(media) : null;
  useEffect(()=>{ const player=playback.current; return ()=>{ player?.pause(); }; },[media?.url,media?.kind,failed,Boolean(invalid)]);
  useEffect(()=>setFailed(false),[media?.url,media?.kind]);
  if (!media) return null;
  return <figure className="my-3 min-w-0 space-y-2" onKeyDown={event=>event.stopPropagation()} onClick={event=>{if (media.kind !== 'image') event.stopPropagation();}}>
    {failed || invalid ? <p role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">Media unavailable. {typeof media.description === 'string' ? media.description : ''}</p> : media.kind === 'image' ? <img src={media.url} alt={media.description} loading="lazy" referrerPolicy="no-referrer" onError={()=>setFailed(true)} className={`mx-auto block h-auto max-w-full rounded-xl object-contain ${compact ? 'max-h-40' : 'max-h-80'}`} /> : media.kind === 'audio' ? <audio ref={node=>{playback.current=node;}} controls preload="none" aria-label={media.caption || 'Question audio'} onError={()=>setFailed(true)} className="w-full max-w-full"><source src={media.url} /></audio> : <video ref={node=>{playback.current=node;}} controls playsInline preload="metadata" aria-label={media.caption || 'Question video'} onError={()=>setFailed(true)} className="mx-auto max-h-80 w-full max-w-full rounded-xl"><source src={media.url} /></video>}
    {media.caption && <figcaption className="text-xs leading-relaxed opacity-80">{media.caption}</figcaption>}
    {!invalid && media.kind !== 'image' && <details className="text-xs"><summary className="min-h-8 cursor-pointer font-semibold">Text description / transcript</summary><p className="mt-2 whitespace-pre-wrap leading-relaxed">{media.description}</p></details>}
  </figure>;
}
