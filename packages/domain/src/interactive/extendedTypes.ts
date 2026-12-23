import type { ExtendedModel,ExtendedVisualKind } from '../../../contracts/interactiveAsset';
import type { ExperimentState } from './models';

export type SubjectCategory='AI foundations'|'Machine learning'|'AI engineering'|'Mathematics'|'Physics'|'Storytelling';
export type FieldSpec =
 | {type:'range';label:string;min:number;max:number;step:number;integer?:boolean;unit?:string;teacher?:boolean}
 | {type:'select';label:string;options:readonly string[];teacher?:boolean}
 | {type:'text';label:string;maxLength:number;multiline?:boolean;teacher?:boolean}
 | {type:'step';label:string;min:number;max:number;teacher?:boolean;resetLabel?:string};
export type Point={x:number;y:number;label?:string;color?:string};
export type Series={label:string;color:string;kind:'line'|'points';points:Point[]};
export type Metric={label:string;value:string|number;detail?:string};
export type Bar={label:string;value:number;color?:string;detail?:string};
export type Node={label:string;detail?:string;color?:string};
export type ModelOutput =
 | {kind:'plot';title:string;xLabel:string;yLabel:string;series:Series[];xDomain:[number,number];yDomain:[number,number];metrics?:Metric[];note?:string}
 | {kind:'bars';title:string;bars:Bar[];max?:number;unit?:string;metrics?:Metric[];note?:string}
 | {kind:'table';title:string;columns:string[];rows:(string|number)[][];metrics?:Metric[];note?:string}
 | {kind:'metrics';title:string;metrics:Metric[];note?:string}
 | {kind:'matrix';title:string;columns:string[];rows:{label:string;values:number[]}[];metrics?:Metric[];note?:string}
 | {kind:'flow';title:string;nodes:Node[];active:number;metrics?:Metric[];note?:string}
 | {kind:'pieces';title:string;pieces:{label:string;detail?:string;color?:string;active?:boolean}[];metrics?:Metric[];note?:string}
 | {kind:'text';title:string;text:string;sections?:{label:string;text:string}[];metrics?:Metric[];note?:string}
 | {kind:'budget';title:string;limit:number;segments:Bar[];metrics:Metric[];note?:string}
 | {kind:'neuron';title:string;inputs:{label:string;value:number;weight:number}[];bias:number;sum:number;activation:string;output:number;metrics:Metric[];note?:string}
 | {kind:'fraction';title:string;numerator:number;denominator:number;metrics:Metric[];note?:string}
 | {kind:'circuit';title:string;voltage:number;resistance:number;current:number;metrics:Metric[];note?:string}
 | {kind:'pendulum';title:string;length:number;angle:number;period:number;metrics:Metric[];note?:string};
export interface ExtendedModelSpec {
 label:string; category:SubjectCategory; description:string; limitation:string;
 defaults:ExperimentState; fields:Record<string,FieldSpec>;
 derive:(s:ExperimentState)=>Partial<Record<ExtendedVisualKind,ModelOutput>>;
 /** Reset dependent state on a meaningful parameter edit. */
 update?:(previous:ExperimentState,field:string,value:number|string)=>ExperimentState;
}
export interface ExtendedVisualSpec {label:string;description:string;model:ExtendedModel;category:SubjectCategory;controls:readonly string[];output:ExtendedVisualKind}
export const range=(label:string,min:number,max:number,step=1,unit?:string):FieldSpec=>({type:'range',label,min,max,step,integer:Number.isInteger(step),...(unit?{unit}:{})});
export const select=(label:string,options:readonly string[]):FieldSpec=>({type:'select',label,options});
export const steps=(label:string,max:number,resetLabel='Reset steps'):FieldSpec=>({type:'step',label,min:0,max,teacher:false,resetLabel});
export const stringField=(label:string,maxLength:number,multiline=false):FieldSpec=>({type:'text',label,maxLength,multiline});
export const colors={purple:'#baa3ff',mint:'#79e3cc',amber:'#ffc975',sky:'#74c9ff',pink:'#ff99ba',gray:'#aab6d1'};
export const round=(n:number,digits=3)=>Number(n.toFixed(digits));
export const pct=(n:number)=>round(100*n,1)+'%';
