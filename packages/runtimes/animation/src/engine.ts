export { validate } from '../../../contracts/animation';
export type { Element, Frame, Scene, Animation } from '../../../contracts/animation';
import type { Element, Frame } from '../../../contracts/animation';
export function stateAt(e:Element,actions:Frame[],t:number){const out={x:0,y:0,opacity:e.opacity??1,scale:1,rotate:0};for(const k of Object.keys(out) as (keyof typeof out)[]){let value=out[k];let start=value,end=value,at=0,dur=0;const sample=(time:number)=>dur===0?end:start+(end-start)*Math.max(0,Math.min(1,(time-at)/dur));for(const f of actions.filter(f=>f.target===e.id&&f.to[k]!==undefined).sort((a,b)=>a.at-b.at)){if(f.at>t)break;value=sample(f.at);start=value;end=f.to[k]!;at=f.at;dur=f.duration;}out[k]=sample(t);}return out;}
