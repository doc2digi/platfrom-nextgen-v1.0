import {createContext,useContext,type CSSProperties} from 'react';
import {useReducedMotion} from 'motion/react';
import {sequenceStage} from './chapterMotion';
/** The chapter playhead drives presentation only; model state remains learner-owned. */
export const SequenceMotion=createContext(1);
export function useSequenceMotion(){
 const progress=useContext(SequenceMotion),reduced=useReducedMotion();
 const stage=(index:number,count:number)=>{const p=sequenceStage(progress,index,count);return reduced?Number(p>=.5):p;};
 return {progress,stage,style:(index:number,count:number):CSSProperties=>({opacity:.16+.84*stage(index,count)})};
}
