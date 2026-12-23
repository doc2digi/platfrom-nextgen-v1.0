export const ACTIVITY_TYPES = [
 {id:'mcq',label:'MCQ & Concept Check',description:'Choose an answer and explain why'},
 {id:'match',label:'Drag & Match',description:'Match pairs using accessible selectors'},
 {id:'ordering',label:'Arrange in Order',description:'Sequence steps with move controls'},
 {id:'missing',label:'Fill Missing Values',description:'Complete a sentence or calculation'},
 {id:'identify',label:'Label & Identify',description:'Identify concepts and their labels'},
 {id:'scenario',label:'Decision & Scenario',description:'Choose a responsible decision'},
 {id:'simulation',label:'Experiment & Simulate',description:'Change inputs and observe results'},
 {id:'debug',label:'Predict & Debug',description:'Predict code output or identify errors'},
 {id:'concept-map',label:'Build a Concept Map',description:'Connect concepts and relationships'},
 {id:'guided',label:'Guided Challenge',description:'Solve a challenge with progressive hints'}
] as const;
export type ActivityType = typeof ACTIVITY_TYPES[number]['id'];
export type ActivityConfig = {type:ActivityType;question:string;choices?:string[];correct?:number; pairs?:{left:string;right:string}[];steps?:string[];answer?:string;hints:string[];explanation:string;variable?:string;values?:number[];outputs?:number[];concepts?:string[];links?:{from:string;to:string;relation:string}[]};
const defaults:Record<ActivityType,ActivityConfig>={
 mcq:{type:'mcq',question:'',choices:[],correct:0,hints:[],explanation:''},
 match:{type:'match',question:'',pairs:[],hints:[],explanation:''},
 ordering:{type:'ordering',question:'',steps:[],hints:[],explanation:''},
 missing:{type:'missing',question:'',answer:'',hints:[],explanation:''},
 identify:{type:'identify',question:'',choices:[],correct:0,hints:[],explanation:''},
 scenario:{type:'scenario',question:'',choices:[],correct:0,hints:[],explanation:''},
 simulation:{type:'simulation',question:'',variable:'',values:[],outputs:[],hints:[],explanation:''},
 debug:{type:'debug',question:'',choices:[],correct:0,hints:[],explanation:''},
 'concept-map':{type:'concept-map',question:'',pairs:[],hints:[],explanation:''},
 guided:{type:'guided',question:'',choices:[],correct:0,hints:[],explanation:''}
};
export const defaultActivityConfig=(type:ActivityType):ActivityConfig=>structuredClone(defaults[type]);
export const activityFields=(type:ActivityType)=>({title:'',body:'',instructions:'',activityType:type,activityConfig:JSON.stringify(defaultActivityConfig(type),null,2),maxAttempts:'3',progressiveHints:'true',approvalStatus:'draft',templateVersion:'1'});
export const isGenericActivity=(kind:string)=>kind==='learning-activity';
export function parseActivity(fields:Record<string,string>):ActivityConfig|null {try{return JSON.parse(fields.activityConfig) as ActivityConfig;}catch{return null;}}
export function validateActivity(fields:Record<string,string>):string[]{const e:string[]=[];const c=parseActivity(fields);if(!fields.title?.trim())e.push('Title is required');if(!fields.instructions?.trim())e.push('Instructions are required');if(!c||!ACTIVITY_TYPES.some(t=>t.id===c.type)){e.push('Choose a valid activity configuration');return e;}if(!c.question?.trim())e.push('Activity question is required');if(!Array.isArray(c.hints)||c.hints.some(h=>typeof h!=='string'))e.push('Hints must be a list of strings');if(!c.explanation?.trim())e.push('Explanation is required');if(![1,2,3].includes(Number(fields.maxAttempts)))e.push('Maximum attempts must be 1–3');if(['mcq','identify','scenario','debug','guided'].includes(c.type)&&(!Array.isArray(c.choices)||c.choices.length<2||!Number.isInteger(c.correct)||c.correct<0||c.correct>=c.choices.length))e.push('Add choices and a valid zero-based correct index');if(['match','concept-map'].includes(c.type)&&(!c.pairs?.length||c.pairs.some(p=>!p.left||!p.right)))e.push('Add matching pairs');if(c.type==='ordering'&&(!c.steps||c.steps.length<2))e.push('Add ordered steps');if(c.type==='missing'&&!c.answer?.trim())e.push('Add the expected answer');if(c.type==='simulation'&&(!c.values?.length||c.values.length!==c.outputs?.length||c.values.some(x=>!Number.isFinite(x))||c.outputs?.some(x=>!Number.isFinite(x))))e.push('Simulation values and outputs must be matching numeric arrays');return e;}
