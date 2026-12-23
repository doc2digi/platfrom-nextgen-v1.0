import type {LearningChapter} from '../../../../../contracts/interactiveAsset';

/** Actual scripted/entrance motion length, independent of the chapter's teaching time. */
export function chapterAnimationDuration(chapter:LearningChapter):number{
 return Math.min(chapter.duration,Math.max(0,...chapter.visuals.map(v=>Math.max(
  v.story?.scenes.reduce((sum,s)=>sum+s.duration,0)??0,
  v.trigger==='chapter'&&v.animation!=='none'&&v.kind!=='svg-story'?v.duration:0
 ))));
}
export const boundedProgress=(position:number,duration:number)=>duration>0?Math.max(0,Math.min(1,position/duration)):1;

/** Stagger meaningful output groups. Keep faint context visible; never hide interactive controls. */
export function sequenceStage(progress:number,index:number,count:number):number{
 if(count<=0)return 1;
 const p=Math.max(0,Math.min(1,progress*(count+.6)-index));
 return p*p*(3-2*p);
}
