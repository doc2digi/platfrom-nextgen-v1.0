import { interactionMediaError, type InteractionMedia } from '../../../../../../../packages/domain/src/project/interactionMedia';
import { InteractionMediaView } from './interactions/InteractionMediaView';

export function InteractionMediaEditor({value,onChange,imageOnly=false,showPreview=true,label='Question media'}:{value?:InteractionMedia;onChange:(media:InteractionMedia | undefined)=>void;imageOnly?:boolean;showPreview?:boolean;label?:string}) {
  const field='mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 sm:text-sm';
  const patch=(changes:Partial<InteractionMedia>)=>onChange({...value!,...changes});
  const error=value ? interactionMediaError(value,imageOnly) : null;
  return <fieldset className="min-w-0 space-y-3 rounded-xl border border-sky-200 bg-sky-50/40 p-3">
    <legend className="px-1 text-xs font-bold text-sky-950">{label}</legend>
    {!value ? <button type="button" className="min-h-11 rounded-lg border border-sky-300 bg-white px-3 text-xs font-bold text-sky-900" onClick={()=>onChange({kind:'image',url:'',description:'',caption:''})}>{imageOnly ? 'Add image' : 'Add image, audio, or video'}</button> : <>
      {!imageOnly && <label className="block text-xs font-bold">Media type<select className={field} value={value.kind} onChange={event=>patch({kind:event.target.value as InteractionMedia['kind'],url:''})}><option value="image">Image / diagram</option><option value="audio">Audio clip</option><option value="video">Video clip</option></select></label>}
      <label className="block text-xs font-bold">Direct media URL<input type="url" maxLength={2048} className={field} value={value.url} onChange={event=>patch({url:event.target.value})} placeholder={value.kind === 'image' ? 'https://example.com/diagram.png' : value.kind === 'audio' ? 'https://example.com/listening.mp3' : 'https://example.com/demonstration.mp4'} /></label>
      <label className="block text-xs font-bold">{value.kind === 'image' ? 'Image description (required)' : 'Text equivalent / transcript (required)'}<textarea rows={3} maxLength={2000} value={value.description} onChange={event=>patch({description:event.target.value})} className={field} /></label>
      <label className="block text-xs font-bold">Caption (optional)<input maxLength={300} className={field} value={value.caption || ''} onChange={event=>patch({caption:event.target.value})} /></label>
      {showPreview && !error && <InteractionMediaView media={value} compact />}
      {error && <p className="text-xs text-amber-800">{error}</p>}
      <button type="button" onClick={()=>onChange(undefined)} className="min-h-11 text-xs font-bold text-rose-700">Remove media</button>
    </>}
    <p className="text-xs leading-relaxed text-slate-600">Use media learners need to inspect or hear to understand this activity. Add a public, direct HTTPS file link; keep clips short. Audio and video pause the main lesson and play only when the learner starts them. AI Write uses captions, so review media-based questions and answer keys yourself.</p>
  </fieldset>;
}
