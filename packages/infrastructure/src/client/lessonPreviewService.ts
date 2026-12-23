import { platformFetch } from './platformAdminService';
export interface LessonPreview {title:string;description:string;thumbnailUrl:string|null;durationSeconds:number;}
function deploymentId(value:string):string|null {
  value=value.trim();
  if (/^[A-Za-z0-9_-]{1,160}$/.test(value)) return value;
  try { const origin=typeof window==='undefined'?'https://vlearn.cogverseai.com':window.location.origin; const url=new URL(value,origin); if(url.username||url.password||!['http:','https:'].includes(url.protocol)||(url.origin!==origin&&url.origin!=='https://vlearn.cogverseai.com'))return null; return /^\/(?:embed|app\/learn|app\/org\/learn)\/([A-Za-z0-9_-]{1,160})\/?$/.exec(url.pathname)?.[1]||null; } catch { return null; }
}
function vlearnEmbedSource(value:string):string|null { const id=deploymentId(value); if(!id)return null; const origin=typeof window==='undefined'?'https://vlearn.cogverseai.com':window.location.origin; const url=new URL(value.trim(),origin); return url.origin!==origin||/^https?:\/\//i.test(value.trim())?`${url.origin}/embed/${id}`:`/embed/${id}`; }
export async function loadLessonPreview(value:string,signal:AbortSignal):Promise<LessonPreview> {
  const id=deploymentId(value),source=vlearnEmbedSource(value);
  if(!id||!source)throw new Error('Invalid lesson link.');
  const origin=new URL(source,window.location.origin).origin;
  const query=origin===window.location.origin?'':`?sourceOrigin=${encodeURIComponent(origin)}`;
  const response=await platformFetch(`/api/deployments/${encodeURIComponent(id)}/preview${query}`,{signal});
  if(!response.ok)throw new Error('Lesson details unavailable.');
  const data=await response.json();
  if(typeof data.title!=='string'||typeof data.description!=='string'||typeof data.durationSeconds!=='number'||!Number.isFinite(data.durationSeconds))throw new Error('Invalid lesson details.');
  const thumbnail=typeof data.thumbnailUrl==='string'?new URL(data.thumbnailUrl,origin):null;
  return {title:data.title,description:data.description,durationSeconds:data.durationSeconds,thumbnailUrl:thumbnail&&['http:','https:'].includes(thumbnail.protocol)?thumbnail.href:null};
}
