import { experimentModels,extendedModels,type ExtendedModel,type LearningModel,type VisualKind,type LearningVisual,type InteractiveDefinition,type LearningChapter } from '../../../contracts/interactiveAsset';
import { defaultExperimentState,experimentLabels,validateExperimentState,tokenize,softmax,cosine,embeddingQueries,attentionTokens,nextPrompts,ragQueries,type ExperimentState } from './models';
import { extendedModelRegistry,extendedVisualRegistry,validateExtendedModel,updateExtendedModel } from './extendedModels';
import {range,select,stringField,type FieldSpec,type SubjectCategory} from './extendedTypes';

export const modelLabels:Record<LearningModel,string>={...experimentLabels,...Object.fromEntries(extendedModels.map(m=>[m,extendedModelRegistry[m].label])) as Record<ExtendedModel,string>,sentence:'Sentence processing (toy transformer)',fruit:'Fruit classifier (nearest class centroid)'};
export const defaults:Record<LearningModel,ExperimentState>={...defaultExperimentState,...Object.fromEntries(extendedModels.map(m=>[m,extendedModelRegistry[m].defaults])) as Record<ExtendedModel,ExperimentState>,sentence:{text:'The robot fixed its arm.',mode:0,focus:3,temperature:1,seed:0},fruit:{labels:0,trained:0,test:0}};
export type VisualSpec={label:string;description:string;model?:LearningModel;category?:SubjectCategory};
export const visualRegistry:Record<VisualKind,VisualSpec>={
 ...extendedVisualRegistry,
 diagram:{label:'Connected process',description:'Animated steps and arrows'},
 'svg-story':{label:'SVG story',description:'Declarative SVG timeline'},
 ...Object.fromEntries(experimentModels.map(model=>[model,{label:experimentLabels[model],description:'Interactive reviewed visual',model}])) as Record<typeof experimentModels[number],VisualSpec>,
 'sentence-input':{label:'Sentence input',description:'Enter a sentence and choose tokenization',model:'sentence'},
 'token-strip':{label:'Token stream',description:'Colored tokens and vocabulary IDs',model:'sentence'},
 'token-vectors':{label:'Vector transformation',description:'Tokens become illustrative embeddings',model:'sentence'},
 'token-attention':{label:'Attention heatmap',description:'Causal attention weights and context',model:'sentence'},
 'token-generation':{label:'Next token & generation',description:'Temperature, probabilities and repeated sampling',model:'sentence'},
 'fruit-label':{label:'Label fruit examples',description:'Teach with labeled examples',model:'fruit'},
 'fruit-train':{label:'Train the classifier',description:'Learn centers from the labeled data',model:'fruit'},
 'fruit-test':{label:'Test a new fruit',description:'Compare distances and predict',model:'fruit'},
 'fruit-feedback':{label:'Correct and retrain',description:'Change labels and compare the learned model',model:'fruit'},
};
const int=(n:unknown,a:number,b:number)=>typeof n==='number'&&Number.isInteger(n)&&n>=a&&n<=b;
export function validateModel(model:LearningModel,value:unknown):ExperimentState{
 if(isExtendedModel(model))return validateExtendedModel(model,value);
 if(model!=='sentence'&&model!=='fruit')return validateExperimentState(model,value);
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid model state.');
 const v=value as ExperimentState, keys=Object.keys(defaults[model]);
 if(Object.keys(v).length!==keys.length||keys.some(k=>!Object.hasOwn(v,k)))throw Error('Invalid model state fields.');
 if(model==='sentence'){
  if(typeof v.text!=='string'||v.text.length>240||!int(v.mode,0,2)||!int(v.focus,0,63)||typeof v.temperature!=='number'||!Number.isFinite(v.temperature)||v.temperature<.2||v.temperature>2||!int(v.seed,0,12))throw Error('Invalid sentence inputs.');
 }else if(!int(v.labels,0,728)||!int(v.trained,0,728)||!int(v.test,0,2)||(Number(v.trained)!==0&& !canTrain(Number(v.trained))))throw Error('Invalid fruit inputs.');
 return Object.fromEntries(keys.map(k=>[k,v[k]]));
}
export function updateModel(model:LearningModel,state:ExperimentState,field:string,value:string|number){
 if(isExtendedModel(model))return updateExtendedModel(model,state,field,value);
 const next={...state};
 if(model==='fruit'){
  if(field==='train'){if(value!==1||!canTrain(Number(state.labels)))throw Error('Label at least one example of each fruit before training.');next.trained=state.labels;return validateModel(model,next);}
  if(field==='trained')throw Error('Train using the reviewed model action.');
 }
 if(!Object.hasOwn(state,field)||typeof state[field]!==typeof value)throw Error('Unknown model input.');
 next[field]=value;
 if(model==='sentence'&&['text','mode','temperature'].includes(field))next.seed=0;
 return validateModel(model,next);
}
export const modelFor=(visual:VisualKind)=>visualRegistry[visual].model;
export function initialModels(chapters:LearningChapter[],previous:InteractiveDefinition['models']={}):InteractiveDefinition['models']{
 const result:InteractiveDefinition['models']={};
 for(const c of chapters)for(const v of c.visuals){const m=modelFor(v.kind);if(m)result[m]={...(previous[m]??defaults[m])};}
 return result;
}
export const visualId=(prefix='visual')=>prefix+'-'+Math.random().toString(36).slice(2,11);
export function makeVisual(kind:VisualKind,id=visualId()):LearningVisual{
 return {id,kind,title:visualRegistry[kind].label,animation:kind==='sentence-input'||kind==='svg-story'?'none':'sequence',trigger:'chapter',duration:5,...(kind==='diagram'?{labels:['Input','Process','Result']}:{}),...(kind==='svg-story'?{story:{title:'Visual explanation',chapters:[{at:0,title:'Process',description:'Observe the change.'}],scenes:[{title:'Process',description:'Observe the change.',duration:8,elements:[{id:'input',type:'rect',x:70,y:110,w:160,h:100,fill:'#6358ab'},{id:'label',type:'text',x:150,y:162,text:'Input',size:24,fill:'white'},{id:'output',type:'text',x:470,y:162,text:'Output',size:26,fill:'white',opacity:0},{id:'flow',type:'line',x:250,y:160,x2:400,y2:160,stroke:'#8de9d2'}],actions:[{target:'output',at:2,duration:2,to:{opacity:1}}]}]}}:{})};
}
export function sentenceTokens(s:ExperimentState){
 const text=String(s.text),mode=Number(s.mode);
 if(mode===0)return tokenize(text);
 const pieces=mode===1?(text.match(/\s+|\p{L}+|\p{N}+|[^\s\p{L}\p{N}]/gu)??[]):Array.from(text);
 return pieces.map(t=>({text:t,id:toyId(t),kind:/^\s+$/u.test(t)?'space' as const:'word' as const}));
}
function toyId(t:string){let n=2166136261;for(const c of t)n=Math.imul(n^c.codePointAt(0)!,16777619);return (n>>>0)%10007+3;}
export function tokenVectors(s:ExperimentState){
 return sentenceTokens(s).filter(t=>t.kind!=='space').slice(0,12).map(t=>({...t,vector:[0,1,2].map(i=>Math.round((Math.sin(toyId(t.text)*(i+1))*0.8)*100)/100)}));
}
export function tokenAttention(s:ExperimentState){
 const tokens=tokenVectors(s),focus=Math.min(Number(s.focus),Math.max(0,tokens.length-1));
 const rows=tokens.map((t,i)=>{const scores=tokens.slice(0,i+1).map(k=>t.vector.reduce((sum,v,d)=>sum+v*k.vector[d],0)/Math.sqrt(3));return [...softmax(scores),...Array(tokens.length-i-1).fill(0)];});
 const weights=rows[focus]??[],context=[0,1,2].map(d=>weights.reduce((sum,w,i)=>sum+w*tokens[i].vector[d],0));
 return {tokens,focus,rows,context};
}
export function tokenGeneration(s:ExperimentState){
 const vocabulary=[' then',' it',' works',' again',' well','.'];
 const count=Number(s.seed),temperature=Number(s.temperature);let prompt=String(s.text),generated:string[]=[];
 function probs(text:string){const hash=toyId(text);return softmax(vocabulary.map((_,i)=>Math.sin(hash*(i+1))*1.5),temperature);}
 for(let i=0;i<count;i++){const p=probs(prompt);let r=((toyId(prompt+':'+i)*997)%10007)/10007,j=0;while(j<p.length-1&&r>p[j]){r-=p[j];j++;}generated.push(vocabulary[j]);prompt+=vocabulary[j];}
 return {generated,candidates:vocabulary.map((text,i)=>({text,probability:probs(prompt)[i]})),prompt};
}
export const fruits=[
 {name:'Red apple',emoji:'🍎',x:.15,y:.8,truth:1},{name:'Green apple',emoji:'🍏',x:.18,y:.72,truth:1},
 {name:'Round apple',emoji:'🍎',x:.25,y:.91,truth:1},{name:'Yellow banana',emoji:'🍌',x:.85,y:.2,truth:2},
 {name:'Green banana',emoji:'🍌',x:.78,y:.3,truth:2},{name:'Long banana',emoji:'🍌',x:.94,y:.12,truth:2}
];
export const fruitTests=[{name:'Small round fruit',emoji:'🍏',x:.24,y:.75,truth:1},{name:'Long curved fruit',emoji:'🍌',x:.8,y:.23,truth:2},{name:'Unusual fruit shape',emoji:'🍎',x:.54,y:.55,truth:1}];
export const fruitLabel=(labels:number,index:number)=>Math.floor(labels/3**index)%3;
export const setFruitLabel=(labels:number,index:number,label:number)=>labels+(label-fruitLabel(labels,index))*3**index;
export const canTrain=(labels:number)=>[1,2].every(k=>fruits.some((_,i)=>fruitLabel(labels,i)===k));
export function fruitResult(s:ExperimentState){
 const centers=[1,2].map(k=>{const group=fruits.filter((_,i)=>fruitLabel(Number(s.trained),i)===k);return group.length?{x:group.reduce((a,f)=>a+f.x,0)/group.length,y:group.reduce((a,f)=>a+f.y,0)/group.length}:null;});
 const test=fruitTests[Number(s.test)],distances=centers.map(c=>c?Math.hypot(c.x-test.x,c.y-test.y):null);
 const prediction=distances[0]===null||distances[1]===null?null:distances[0]<=distances[1]?1:2;
 return {centers,test,distances,prediction,stale:s.labels!==s.trained};
}

export const isExtendedModel=(model:LearningModel):model is ExtendedModel=>(extendedModels as readonly string[]).includes(model);
export function visualCategory(kind:VisualKind):SubjectCategory {
 const v=visualRegistry[kind];return v.category??(v.model==='rectangle-area'?'Mathematics':v.model==='fruit'?'Machine learning':v.model==='rag'||v.model==='evaluation'?'AI engineering':v.model?'AI foundations':'Storytelling');
}
export const visualCategories:SubjectCategory[]=['AI foundations','Machine learning','AI engineering','Mathematics','Physics','Storytelling'];
/** Shared teacher controls; model-owned internal counters/learned state never appear as starting-value inputs. */
const legacyFields:Partial<Record<LearningModel,Record<string,FieldSpec>>>={
 sentence:{text:stringField('Starting sentence',240),mode:select('Tokenizer mode',['Toy subword vocabulary','Word / punctuation pieces','Characters']),temperature:range('Starting temperature',.2,2,.1)},
 tokenizer:{text:stringField('Starting sentence',240)},embeddings:{query:select('Starting query',embeddingQueries.map(q=>q.label))},attention:{token:select('Focused token',[...attentionTokens])},
 'next-token':{prompt:select('Starting prompt',nextPrompts.map(q=>q.text)),temperature:range('Starting temperature',.2,2,.1)},
 rag:{query:select('Starting query',ragQueries.map(q=>q.text)),k:range('Top-k passages',1,4),budget:range('Evidence budget',12,120)},
 evaluation:{k:range('Top-k passages',1,4),threshold:range('Similarity cutoff',0,1,.1)},'rectangle-area':{width:range('Width',1,12),height:range('Height',1,12)},
};
export function teacherFields(model:LearningModel):Record<string,FieldSpec>{
 const fields=isExtendedModel(model)?extendedModelRegistry[model].fields:legacyFields[model]??{};
 return Object.fromEntries(Object.entries(fields).filter(([,f])=>f.teacher!==false&&f.type!=='step'));
}
export function modelDescription(model:LearningModel){return isExtendedModel(model)?extendedModelRegistry[model].description:modelLabels[model];}
export function modelLimit(model:LearningModel){return isExtendedModel(model)?extendedModelRegistry[model].limitation:'Illustrative reviewed learning model; not production inference.';}
/** AI planning sees exactly which models/visuals and editable defaults are supported. */
export function generationRegistry(){
 return Object.entries(visualRegistry).map(([kind,v])=>({kind,label:v.label,description:v.description,category:visualCategory(kind as VisualKind),...(v.model?{model:v.model}:{})}));
}
export function generationModelSettings(){
 return Object.fromEntries(Object.keys(defaults).map(k=>{const model=k as LearningModel;return [model,Object.fromEntries(Object.entries(teacherFields(model)).map(([key,f])=>[key,{...f,default:defaults[model][key]}]))];}));
}
