import type { ExperimentModel } from '../../../contracts/interactiveAsset';

export const experimentLabels: Record<ExperimentModel,string> = {
  tokenizer:'Token boundaries', embeddings:'Semantic similarity', attention:'Causal self-attention',
  'next-token':'Next-token probability', rag:'Retrieval and context', evaluation:'Grounding and evaluation',
  'rectangle-area':'Rectangle area',
};
export type ExperimentState = Record<string,string|number>;
export const defaultExperimentState: Record<ExperimentModel,ExperimentState> = {
  tokenizer:{text:'AI engineers build intelligent systems.'}, embeddings:{query:0}, attention:{token:3},
  'next-token':{prompt:0,temperature:1,seed:0}, rag:{query:0,k:2,budget:80}, evaluation:{k:2,threshold:0.6},
  'rectangle-area':{width:4,height:3},
};
const finite=(v:unknown,a:number,b:number)=>typeof v==='number'&&Number.isFinite(v)&&v>=a&&v<=b;
const int=(v:unknown,a:number,b:number)=>finite(v,a,b)&&Number.isInteger(v);
export function validateExperimentState(model: ExperimentModel, value: unknown): ExperimentState {
  if (!value||typeof value!=='object'||Array.isArray(value)) throw Error('Experiment inputs must be an object.');
  const o=value as ExperimentState, keys=Object.keys(defaultExperimentState[model]);
  if(Object.keys(o).length!==keys.length || keys.some(k=>!Object.hasOwn(o,k))) throw Error('Unexpected experiment input.');
  const valid = model==='tokenizer' ? typeof o.text==='string'&&o.text.length<=240 :
    model==='embeddings' ? int(o.query,0,2) :
    model==='attention' ? int(o.token,0,4) :
    model==='next-token' ? int(o.prompt,0,2)&&finite(o.temperature,.2,2)&&int(o.seed,0,1_000_000) :
    model==='rag' ? int(o.query,0,2)&&int(o.k,1,4)&&int(o.budget,12,120) :
    model==='evaluation' ? int(o.k,1,4)&&finite(o.threshold,0,1) :
    model==='rectangle-area' ? int(o.width,1,12)&&int(o.height,1,12) : false;
  if(!valid) throw Error('Experiment input is outside the supported range.');
  return Object.fromEntries(keys.map(k=>[k,o[k]]));
}
const vocab=['intelligent','engine','ing','tion','able','learn','systems','build','ment','ness','model','AI','ers','un','pre','re','the','and','a','s'];
/** Toy greedy subword splitter, not a production tokenizer or real vocabulary IDs. */
export function tokenize(text:string) {
  const parts = text.match(/\s+|\p{L}+|\p{N}+|[^\s\p{L}\p{N}]/gu) || [];
  const output: {text:string;id:number;kind:'word'|'piece'|'space'|'symbol'}[]=[];
  for(const part of parts) {
    if (/^\s+$/u.test(part)) { output.push({text:part,id:1,kind:'space'}); continue; }
    if(!/^\p{L}+$/u.test(part)){ output.push({text:part,id:2,kind:'symbol'}); continue; }
    let remaining=part;
    while(remaining.length){
      const match=[...vocab].sort((a,b)=>b.length-a.length).find(v=>remaining.startsWith(v));
      // Group an unknown span up to the next known suffix; do not split every letter.
      const chars=Array.from(remaining);let end=1;while(end<chars.length&&!vocab.some(v=>chars.slice(end).join('').startsWith(v)))end++;
      const piece=match||chars.slice(0,end).join(''); remaining=remaining.slice(piece.length);
      output.push({text:piece,id:match?vocab.indexOf(match)+3:0,kind:piece===part?'word':'piece'});
    }
  }
  return output;
}
export const cosine=(a:readonly number[],b:readonly number[])=>{
  const na=Math.hypot(...a),nb=Math.hypot(...b);return na&&nb?a.reduce((n,v,i)=>n+v*b[i],0)/(na*nb):0;
};
export const embeddingExamples=[
  {label:'Python',vector:[.91,.26],group:'Programming'}, {label:'APIs',vector:[.83,.46],group:'Programming'},
  {label:'Functions',vector:[.97,.12],group:'Programming'}, {label:'Tennis',vector:[-.42,.91],group:'Sports'},
  {label:'Cricket',vector:[-.63,.79],group:'Sports'}, {label:'Football',vector:[-.82,.56],group:'Sports'},
  {label:'Transformer',vector:[.62,-.75],group:'AI'}, {label:'RAG',vector:[.4,-.92],group:'AI'},
  {label:'Embeddings',vector:[.72,-.66],group:'AI'},
];
export const embeddingQueries=[{label:'Coding in Python',vector:[.95,.27]},{label:'Team sports',vector:[-.65,.76]},{label:'Language models',vector:[.51,-.86]}];
export function embeddingRank(query:number){return embeddingExamples.map(e=>({...e,score:cosine(e.vector,embeddingQueries[query].vector)})).sort((a,b)=>b.score-a.score);}
export function softmax(logits:readonly number[],temperature=1) {
  const scaled=logits.map(x=>x/temperature), max=Math.max(...scaled), values=scaled.map(x=>Math.exp(x-max)), sum=values.reduce((a,b)=>a+b,0);return values.map(x=>x/sum);
}
export const attentionTokens=['The','robot','fixed','its','arm'];
const queries=[[.4,.3],[1,.6],[.5,.8],[1.7,.3],[1,.6]];
const keys=[[.1,.2],[1.7,.3],[.5,.7],[.3,.1],[.9,.7]];
const values=[[.1,.2],[.9,.6],[.2,.8],[.4,.1],[.8,.9]];
export function attentionRow(token:number) {
  const q=queries[token],scores=keys.map((k,i)=>i<=token?(q[0]*k[0]+q[1]*k[1])/Math.sqrt(2):null);
  const p=softmax(scores.slice(0,token+1) as number[]);
  const weights=keys.map((_,i)=>p[i]??0);
  return {q,k:keys,v:values,scores,weights,context:[0,1].map(dim=>weights.reduce((sum,w,i)=>sum+w*values[i][dim],0))};
}
export const nextPrompts=[
 {text:'The capital of France is',tokens:[' Paris',' Lyon',' London',' Rome'],logits:[3.2,1,.4,0]},
 {text:'The robot picked up the',tokens:[' box',' book',' cup',' moon'],logits:[2.25,1.9,1.5,-.5]},
 {text:'To build a RAG app, we first',tokens:[' load',' retrieve',' paint',' sleep'],logits:[2.5,1.9,-.6,-1.2]},
];
export function nextToken(prompt:number,temperature:number,seed:number) {
  const item=nextPrompts[prompt], probs=softmax(item.logits,temperature);
  // Deterministic pseudorandom choice, portable through runtime snapshot.
  let mixed=Math.imul(seed^0x9e3779b9,0x85ebca6b);
  mixed=Math.imul(mixed^(mixed>>>16),0xc2b2ae35);
  let random=((mixed^(mixed>>>13))>>>0)/2**32; let selected=0;
  if(seed>0) {for(;selected<probs.length-1&&random>probs[selected];selected++) random-=probs[selected];}
  return {...item,probs,selected:seed?item.tokens[selected]:null};
}
export const knowledge=[
 {id:'roadmap',title:'AI Engineering Roadmap',text:'Learn Python and HTTP APIs. Study LLM fundamentals, then build and evaluate a RAG project.',vector:[.9,.5,.1],tokens:21},
 {id:'rag',title:'RAG Guide',text:'Retrieve relevant passages from an index and include them in the prompt. Generate an answer using the evidence.',vector:[.4,1,.1],tokens:25},
 {id:'python',title:'Python Handbook',text:'Practice functions, data structures, HTTP clients, JSON and testing.',vector:[.95,.1,.05],tokens:14},
 {id:'evaluation',title:'Evaluation Playbook',text:'Use a held-out question set; test relevance, faithfulness, and citation accuracy.',vector:[.2,.75,.65],tokens:18},
];
export const ragQueries=[
 {text:'How do I become an AI engineer?',vector:[.91,.53,.08],relevant:['roadmap','python']},
 {text:'How does RAG work?',vector:[.4,.98,.07],relevant:['rag']},
 {text:'What Python skills do I need?',vector:[.99,.08,.02],relevant:['python']},
];
export function retrieve(query:number,k:number,budget:number,threshold=0){
 const ranked=knowledge.map(d=>({...d,score:cosine(d.vector,ragQueries[query].vector)})).sort((a,b)=>b.score-a.score);
 const selected=ranked.filter(d=>d.score>=threshold).slice(0,k);
 let used=0;
 const context=selected.filter(d=>{if(used+d.tokens>budget)return false;used+=d.tokens;return true;});
 const relevant=ragQueries[query].relevant,matched=context.filter(d=>relevant.includes(d.id));
 // Answers deliberately extract source passages; no live model or invented certainty.
 return {ranked,selected,context,used,answer:matched.length?matched[0].text:'The selected passages do not establish an answer. Retrieve more relevant evidence.',source:matched[0]?.title??null,
  precision:context.length?matched.length/context.length:0,recall:matched.length/relevant.length};
}
export function evaluation(k:number,threshold:number) {
 const queries=ragQueries.map((q,i)=>({...q,...retrieve(i,k,120,threshold)}));
 return {queries,precision:queries.reduce((n,q)=>n+q.precision,0)/queries.length,recall:queries.reduce((n,q)=>n+q.recall,0)/queries.length,
  supported:queries.filter(q=>q.source).length, total:queries.length};
}
