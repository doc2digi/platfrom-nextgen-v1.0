import type {ExtendedModel,ExtendedVisualKind} from '../../../contracts/interactiveAsset';
import type {ExperimentState} from './models';
import {colors as C,range,select,steps,stringField,round as r,pct,type ExtendedModelSpec,type ExtendedVisualSpec,type ModelOutput,type Point,type Series} from './extendedTypes';

const n=(s:ExperimentState,k:string)=>Number(s[k]);
const text=(s:ExperimentState,k:string)=>String(s[k]);
const line=(label:string,color:string,points:Point[]):Series=>({label,color,kind:'line',points});
const scatter=(label:string,color:string,points:Point[]):Series=>({label,color,kind:'points',points});
const metric=(label:string,value:string|number,detail?:string)=>({label,value,detail});
const seq=(count:number,fn:(i:number)=>Point)=>Array.from({length:count},(_,i)=>fn(i));
const mean=(values:number[])=>values.reduce((a,b)=>a+b,0)/Math.max(1,values.length);
const plot=(title:string,xLabel:string,yLabel:string,xDomain:[number,number],yDomain:[number,number],series:Series[],note?:string):ModelOutput=>({kind:'plot',title,xLabel,yLabel,xDomain,yDomain,series,note});
const resetOn=(step:string)=>(s:ExperimentState,field:string,value:string|number)=>({...s,[field]:value,...(field===step?{}:{[step]:0})});
const toyWords=['lower','lowest','newer','wider','lower','lower','newer'];
export function bpeHistory(corpus:string,limit:number){
 let words=(corpus.trim().match(/[\p{L}\p{N}]+/gu)??[]).slice(0,36).map(w=>Array.from(w).slice(0,32));
 const history:{pair:string;count:number;pieces:number}[]=[];
 for(let step=0;step<limit;step++){
  const counts=new Map<string,{a:string;b:string;count:number}>();
  for(const w of words)for(let i=0;i<w.length-1;i++){const a=w[i],b=w[i+1],key=JSON.stringify([a,b]),c=counts.get(key);counts.set(key,{a,b,count:(c?.count??0)+1});}
  const best=[...counts.values()].sort((a,b)=>b.count-a.count||(a.a+a.b).localeCompare(b.a+b.b,'en'))[0];if(!best||best.count<2)break;
  words=words.map(w=>{const result:string[]=[];for(let i=0;i<w.length;i++)if(w[i]===best.a&&w[i+1]===best.b){result.push(best.a+best.b);i++;}else result.push(w[i]);return result;});
  history.push({pair:best.a+' + '+best.b,count:best.count,pieces:words.flat().length});
 }
 return {words,history};
}
const regressionData=[[{x:-2,y:-2.8},{x:-1,y:-1.1},{x:0,y:.4},{x:1,y:2.3},{x:2,y:3.5}],[{x:-2,y:3.5},{x:-1,y:1.7},{x:0,y:.2},{x:1,y:-.9},{x:2,y:-2.5}]];
export function regressionFit(dataset:number,rate:number,iterations:number){
 const data=regressionData[dataset];let w=0,b=0;const losses:number[]=[];
 for(let i=0;i<=iterations;i++){const residuals=data.map(p=>w*p.x+b-p.y);losses.push(mean(residuals.map(e=>e*e)));if(i===iterations)break;const dw=2*mean(residuals.map((e,j)=>e*data[j].x)),db=2*mean(residuals);w-=rate*dw;b-=rate*db;}
 return {data,w,b,losses};
}
export function gradientPath(start:number,rate:number,iterations:number){
 const path=[start];for(let i=0;i<iterations;i++)path.push(path.at(-1)!-rate*2*path.at(-1)!);return path;
}
const samples=[{x:1,y:1,c:0},{x:1.5,y:2,c:0},{x:2,y:1,c:0},{x:2.7,y:3.1,c:0},{x:4,y:4,c:1},{x:5,y:4.5,c:1},{x:4.2,y:5,c:1},{x:3.1,y:2.8,c:1}];
const clusterData=[{x:.8,y:1.2},{x:1.3,y:1.8},{x:1.9,y:1.1},{x:2,y:2.4},{x:4.5,y:4.8},{x:4,y:4.2},{x:5.4,y:4.6},{x:5,y:5.5},{x:1,y:5},{x:1.8,y:5.4},{x:1.9,y:4.7}];
const dist=(p:Point,q:Point)=>Math.hypot(p.x-q.x,p.y-q.y);
const groups=[C.mint,C.purple,C.amber];
export function kmeansRun(k:number,iterations:number){
 let centers:Point[]=[{x:1,y:1},{x:3,y:3},{x:4,y:5}].slice(0,k);const losses:number[]=[];
 let assignment:number[]=[];
 for(let i=0;i<=iterations;i++){
  assignment=clusterData.map(p=>centers.reduce((best,c,j)=>dist(p,c)<dist(p,centers[best])?j:best,0));
  losses.push(clusterData.reduce((sum,p,j)=>sum+dist(p,centers[assignment[j]])**2,0));
  if(i===iterations)break;
  centers=centers.map((c,j)=>{const a=clusterData.filter((_,i)=>assignment[i]===j);return a.length?{x:mean(a.map(p=>p.x)),y:mean(a.map(p=>p.y))}:c;});
 }
 return {centers,assignment,losses};
}
const documentText='Artificial intelligence models learn patterns from examples. Retrieval augmented generation searches documents before answering a question. Relevant text is placed in the prompt so an answer can cite its evidence. Tokenization converts text into pieces. Embeddings represent text using numerical vectors. Evaluation checks whether answers are correct and grounded.';
const words=(t:string)=>t.toLowerCase().match(/[\p{L}\p{N}]+/gu)??[];
export function chunkRetrieval(source:string,query:string,size:number,overlap:number,k:number,budget:number){
 const w=source.trim().split(/\s+/u).filter(Boolean);const chunks:{id:string;content:string;length:number;score:number}[]=[];const stride=Math.max(1,size-Math.min(size-1,overlap)),q=words(query),counts=(a:string[])=>{const m=new Map<string,number>();for(const t of a)m.set(t,(m.get(t)??0)+1);return m;},qc=counts(q);
 for(let i=0;i<w.length;i+=stride){const part=w.slice(i,i+size),c=counts(words(part.join(' '))),dot=[...qc].reduce((sum,[t,v])=>sum+v*(c.get(t)??0),0),norm=(a:Map<string,number>)=>Math.hypot(...a.values());chunks.push({id:'C'+(chunks.length+1),content:part.join(' '),length:part.length,score:norm(qc)*norm(c)?dot/(norm(qc)*norm(c)):0});if(i+size>=w.length)break;}
 const ranked=[...chunks].sort((a,b)=>b.score-a.score||Number(a.id.slice(1))-Number(b.id.slice(1)));let used=0;const selected:typeof chunks=[];
 for(const c of ranked.slice(0,k))if(c.score>0&&used+c.length<=budget){selected.push(c);used+=c.length;}
 return {chunks,ranked,selected,used};
}
const evalScores=[.97,.88,.82,.68,.57,.51,.46,.38,.26,.12],evalTruth=[1,1,0,1,0,1,0,1,0,0];
export function classifierMetrics(threshold:number){
 let tp=0,fp=0,tn=0,fn=0;evalScores.forEach((p,i)=>{const pred=p>=threshold;if(pred&&evalTruth[i])tp++;else if(pred)fp++;else if(evalTruth[i])fn++;else tn++;});
 const div=(a:number,b:number)=>b?a/b:0,precision=div(tp,tp+fp),recall=div(tp,tp+fn);
 return {tp,fp,tn,fn,precision,recall,accuracy:div(tp+tn,evalScores.length),f1:div(2*precision*recall,precision+recall)};
}
const rand=(seed:number,index:number)=>{let x=Math.imul(seed+index+1,0x9e3779b1);x^=x>>>16;x=Math.imul(x,0x85ebca6b);x^=x>>>13;return (x>>>0)/2**32;};
export const extendedModelRegistry:Record<ExtendedModel,ExtendedModelSpec>={
 bpe:{label:'Learn subword merges',category:'AI foundations',description:'Train a tiny character-to-subword vocabulary by counting frequent adjacent pairs.',limitation:'Toy BPE: first 36 words, up to 32 characters per word; repeated pairs only, no production byte vocabulary or token IDs.',defaults:{corpus:toyWords.join(' '),merges:0},fields:{corpus:stringField('Training corpus',360,true),merges:steps('Learn next merge',15)},update:resetOn('merges'),derive:s=>{
  const a=bpeHistory(text(s,'corpus'),n(s,'merges'));return {'bpe-pieces':{kind:'pieces',title:'Current subword pieces',pieces:a.words.flatMap((w,i)=>w.map(p=>({label:p,detail:'Word '+(i+1),color:i%2?C.mint:C.purple}))),metrics:[metric('Words',a.words.length),metric('Pieces',a.words.flat().length),metric('Merges applied',a.history.length)]},'bpe-merges':{kind:'table',title:'Learned merges',columns:['Step','Pair','Frequency','Remaining pieces'],rows:a.history.map((h,i)=>[i+1,h.pair,h.count,h.pieces])}};
 }},
 regression:{label:'Train linear regression',category:'Machine learning',description:'Fit a line using gradient descent on a tiny labeled dataset.',limitation:'Illustrative full-batch least squares on five points; real models require validation.',defaults:{dataset:0,rate:.1,iterations:0},fields:{dataset:select('Training dataset',['Rising trend','Falling trend']),rate:range('Learning rate',.01,.25,.01),iterations:steps('Train one step',40,'Reset training')},update:resetOn('iterations'),derive:s=>{
  const a=regressionFit(n(s,'dataset'),n(s,'rate'),n(s,'iterations'));return {'regression-fit':{...plot('Fit a line','Feature x','Target y',[-2.5,2.5],[-5,5],[scatter('Examples',C.mint,a.data),line('Learned line',C.purple,[{x:-2.5,y:-2.5*a.w+a.b},{x:2.5,y:2.5*a.w+a.b}])]),metrics:[metric('Slope',r(a.w)),metric('Intercept',r(a.b)),metric('Mean squared error',r(a.losses.at(-1)!))]} as ModelOutput,'regression-loss':plot('Loss during training','Training step','MSE',[0,40],[0,Math.max(1,a.losses[0]*1.1)],[line('Loss',C.amber,a.losses.map((y,x)=>({x,y})))])};
 }},
 gradient:{label:'Gradient descent on a bowl',category:'Machine learning',description:'Follow each update on L(x) = x² and compare learning rates.',limitation:'One-dimensional convex teaching objective. Large learning rates can overshoot.',defaults:{start:3,rate:.2,iterations:0},fields:{start:range('Starting x',-4,4,.25),rate:range('Learning rate',.05,1.05,.05),iterations:steps('Take a gradient step',20)},update:resetOn('iterations'),derive:s=>{
  const path=gradientPath(n(s,'start'),n(s,'rate'),n(s,'iterations')),x=path.at(-1)!,bound=Math.max(4,Math.abs(x),...path.map(Math.abs))*1.1;
  return {'gradient-curve':{...plot('Loss surface','Parameter x','Loss',[-bound,bound],[0,bound*bound],[line('L = x²',C.sky,seq(65,i=>{const v=-bound+2*bound*i/64;return{x:v,y:v*v};})),scatter('Visited parameters',C.amber,path.map(x=>({x,y:x*x}))),scatter('Current point',C.mint,[{x,y:x*x}])]),metrics:[metric('x',r(x)),metric('Gradient',r(2*x)),metric('Loss',r(x*x))]} as ModelOutput,'gradient-history':{kind:'table',title:'Update trace',columns:['Step','x','Loss'],rows:path.map((x,i)=>[i,r(x),r(x*x)])}};
 }},
 neuron:{label:'One artificial neuron',category:'Machine learning',description:'Change inputs, weights, bias and activation; observe weighted sum and output.',limitation:'A single neuron is not a trained neural network.',defaults:{x1:1,x2:.5,w1:.8,w2:-.4,bias:.1,activation:0},fields:{x1:range('Input x₁',-2,2,.1),x2:range('Input x₂',-2,2,.1),w1:range('Weight w₁',-2,2,.1),w2:range('Weight w₂',-2,2,.1),bias:range('Bias',-2,2,.1),activation:select('Activation',['Sigmoid','ReLU','Tanh'])},derive:s=>{
  const z=n(s,'x1')*n(s,'w1')+n(s,'x2')*n(s,'w2')+n(s,'bias'),a=n(s,'activation'),fn=(x:number)=>a===0?1/(1+Math.exp(-x)):a===1?Math.max(0,x):Math.tanh(x),b=Math.max(5,Math.abs(z)+.25);return {'neuron-network':{kind:'neuron',title:'Input → weighted sum → activation',inputs:[{label:'x₁',value:n(s,'x1'),weight:n(s,'w1')},{label:'x₂',value:n(s,'x2'),weight:n(s,'w2')}],bias:n(s,'bias'),sum:z,activation:['Sigmoid','ReLU','Tanh'][a],output:fn(z),metrics:[metric('Weighted sum',r(z)),metric('Output',r(fn(z)))]},'neuron-activation':plot('Activation response','Weighted sum z','Output',[-b,b],[a===2?-1:0,a===1?b:1.05],[line('Activation',C.purple,seq(61,i=>{const x=-b+2*b*i/60;return{x,y:fn(x)};})),scatter('Current neuron',C.mint,[{x:z,y:fn(z)}])])};
 }},
 'classifier-eval':{label:'Evaluate a binary classifier',category:'Machine learning',description:'Change the classification threshold and inspect a computed confusion matrix, precision and recall.',limitation:'Ten labeled illustrative scores; undefined precision/recall are displayed as zero.',defaults:{threshold:.5},fields:{threshold:range('Decision threshold',0,1,.01)},derive:s=>{
  const a=classifierMetrics(n(s,'threshold')),m=[metric('Precision',pct(a.precision)),metric('Recall',pct(a.recall)),metric('Accuracy',pct(a.accuracy)),metric('F1',pct(a.f1))];return {'classification-matrix':{kind:'matrix',title:'Actual vs predicted',columns:['Predicted positive','Predicted negative'],rows:[{label:'Actual positive',values:[a.tp,a.fn]},{label:'Actual negative',values:[a.fp,a.tn]}],metrics:m},'classification-metrics':{kind:'bars',title:'Classification metrics',max:1,unit:'ratio',bars:[{label:'Precision',value:a.precision},{label:'Recall',value:a.recall},{label:'Accuracy',value:a.accuracy},{label:'F1',value:a.f1}],metrics:m}};
 }},
 knn:{label:'K-nearest neighbors',category:'Machine learning',description:'Move a query point and vary k; predict the class by nearby labeled examples.',limitation:'Euclidean distance in two authored features; deterministic tie-break favors class A.',defaults:{x:3,y:3,k:1},fields:{x:range('Query x',0,6,.1),y:range('Query y',0,6,.1),k:select('Neighbors k',['1','3','5','7'])},derive:s=>{
  const q={x:n(s,'x'),y:n(s,'y')},k=[1,3,5,7][n(s,'k')],ranked=samples.map((p,i)=>({...p,i,d:dist(p,q)})).sort((a,b)=>a.d-b.d||a.i-b.i).slice(0,k),a=ranked.filter(p=>p.c===0).length,b=k-a;
  return {'knn-map':{...plot('Find the nearest examples','Feature x','Feature y',[0,6],[0,6],[scatter('Class A',C.mint,samples.filter(p=>p.c===0)),scatter('Class B',C.purple,samples.filter(p=>p.c===1)),scatter('Nearest neighbors',C.amber,ranked),scatter('Query',C.sky,[q])]),metrics:[metric('Prediction',a>=b?'A':'B'),metric('Neighbors',k)]} as ModelOutput,'knn-votes':{kind:'bars',title:'Neighbor votes',max:k,bars:[{label:'Class A',value:a,color:C.mint},{label:'Class B',value:b,color:C.purple}],metrics:[metric('Winner',a>=b?'A':'B')]}};
 }},
 kmeans:{label:'K-means clustering',category:'Machine learning',description:'Assign points to the nearest center, recompute centers and repeat.',limitation:'Two-dimensional deterministic seeded centroids; convergence depends on initialization.',defaults:{k:2,iterations:0},fields:{k:range('Clusters',2,3,1),iterations:steps('Update centers',15)},update:resetOn('iterations'),derive:s=>{
  const k=n(s,'k'),a=kmeansRun(k,n(s,'iterations'));return {'kmeans-map':{...plot('Points and cluster centers','Feature x','Feature y',[0,6],[0,6],[...a.centers.map((_,i)=>scatter('Cluster '+(i+1),groups[i],clusterData.filter((_,j)=>a.assignment[j]===i))),scatter('Centers',C.sky,a.centers.map((p,i)=>({...p,label:'C'+(i+1)})))]),metrics:[metric('Inertia',r(a.losses.at(-1)!)),metric('Iterations',n(s,'iterations'))]} as ModelOutput,'kmeans-history':plot('Within-cluster squared distance','Step','Inertia',[0,15],[0,Math.max(1,a.losses[0]*1.1)],[line('Inertia',C.amber,a.losses.map((y,x)=>({x,y})))])};
 }},
 'chunk-retrieval':{label:'Chunk and retrieve documents',category:'AI engineering',description:'Split an editable document, overlap chunks, rank with term-frequency cosine similarity, and assemble evidence under a budget.',limitation:'Lexical retrieval, not semantic embeddings; budgets count whitespace-delimited words, not model tokens. No LLM is called.',defaults:{source:documentText,query:'retrieval documents answer',size:14,overlap:3,k:3,budget:45},fields:{source:stringField('Source document',1800,true),query:stringField('Search question',180),size:range('Chunk size (words)',5,40,1),overlap:range('Overlap (clamped below size)',0,15,1),k:range('Top K',1,8,1),budget:range('Evidence budget (words)',10,150,5)},derive:s=>{
  const a=chunkRetrieval(text(s,'source'),text(s,'query'),n(s,'size'),n(s,'overlap'),n(s,'k'),n(s,'budget'));return {'chunk-documents':{kind:'pieces',title:'Document → overlapping chunks',pieces:a.chunks.map(c=>({label:c.id,detail:c.content,color:a.selected.some(x=>x.id===c.id)?C.mint:C.purple})),metrics:[metric('Chunks',a.chunks.length)]},'chunk-ranking':{kind:'bars',title:'Lexical cosine match',max:1,bars:a.ranked.slice(0,12).map(c=>({label:c.id,value:r(c.score),color:a.selected.some(x=>x.id===c.id)?C.mint:C.purple,detail:c.content})),metrics:[metric('Eligible in budget',a.selected.length)]},'chunk-context':{kind:'text',title:'Augmented context',text:'Question: '+text(s,'query'),sections:a.selected.map(c=>({label:c.id+' · '+c.length+' words',text:c.content})),metrics:[metric('Evidence words',a.used),metric('Budget',n(s,'budget'))],note:a.selected.length?'Read the evidence to produce a grounded answer.':'No positive-scoring chunk fits the budget.'}};
 }},
 'context-budget':{label:'Context window and token budget',category:'AI engineering',description:'Allocate an illustrative fixed window among instructions, history, evidence, query and output.',limitation:'Counts are explicitly supplied estimates, not real tokenizer or provider limits.',defaults:{window:0,system:100,history:400,evidence:900,query:100,output:400},fields:{window:select('Teaching context window',['2,048','4,096','8,192']),system:range('System tokens',0,1000,50),history:range('History tokens',0,4000,100),evidence:range('Evidence tokens',0,8000,100),query:range('Query tokens',0,1000,50),output:range('Reserved output',0,2000,50)},derive:s=>{
  const limit=[2048,4096,8192][n(s,'window')],parts=['system','history','evidence','query','output'].map(k=>({label:k[0].toUpperCase()+k.slice(1),value:n(s,k)})),total=parts.reduce((a,b)=>a+b.value,0),m=[metric('Requested tokens',total),metric('Window',limit),metric(total>limit?'Over budget':'Available',Math.abs(limit-total))];return {'context-stack':{kind:'budget',title:'Context allocation',limit,segments:parts.map((p,i)=>({...p,color:[C.purple,C.sky,C.mint,C.amber,C.pink][i]})),metrics:m},'context-metrics':{kind:'metrics',title:total>limit?'Over budget — remove or summarize input':'Fits the teaching window',metrics:m}};
 }},
 'agent-workflow':{label:'Tool-using agent simulation',category:'AI engineering',description:'Trace an illustrative plan, tool approval, mock observation and grounded response.',limitation:'Deterministic teaching workflow: no live tool, credential, network call or real external action.',defaults:{task:0,approval:0,step:0},fields:{task:select('Task',['Answer from a handbook','Calculate an area','Look up a mock order']),approval:{...select('Tool approval',['Not approved','Approved']),teacher:false},step:steps('Advance agent',4,'Restart trace')},update:(s,field,value)=>{if(field==='task')return {...s,task:value,approval:0,step:0};if(field==='approval')return {...s,approval:value,step:Math.min(n(s,'step'),1)};return {...s,[field]:n(s,'approval')===1?value:Math.min(Number(value),1)};},derive:s=>{
  const task=n(s,'task'),approved=n(s,'approval')===1,desired=n(s,'step'),active=approved?desired:Math.min(desired,1),tools=['searchHandbook','calculateArea','readMockOrder'],results=['Handbook says: retrieval adds evidence.','4 × 6 = 24 square units.','Demo order: shipped.'],nodes=[{label:'Understand request',detail:['Find evidence','Calculate an area','Find order status'][task]},{label:'Propose tool',detail:tools[task]},{label:'Tool mock',detail:approved?'Permission granted':'Awaiting approval'},{label:'Observe result',detail:active>=3?results[task]:'Not executed'},{label:'Respond',detail:active>=4?results[task]:'Await observation'}];return {'agent-trace':{kind:'flow',title:'Agent execution trace',nodes,active,metrics:[metric('State',!approved&&desired>=1?'Waiting for approval':active===4?'Complete':'In progress')]},'agent-result':{kind:'text',title:'Trusted tool observation',text:active>=3?results[task]:'No observation yet. Approve and advance the mock workflow.'}};
 }},
 'vector-search':{label:'Vector search geometry',category:'AI foundations',description:'Move a query vector and compare cosine similarity with Euclidean distance.',limitation:'Authored two-dimensional points, not semantic embeddings.',defaults:{x:.8,y:.4,metric:0,k:3},fields:{x:range('Query x',-1,1,.1),y:range('Query y',-1,1,.1),metric:select('Ranking method',['Cosine (higher is better)','Euclidean (lower is better)']),k:range('Top K',1,5,1)},derive:s=>{
  const q={x:n(s,'x'),y:n(s,'y')},pts=[{x:.9,y:.3,label:'A'},{x:.5,y:.8,label:'B'},{x:-.7,y:.4,label:'C'},{x:.1,y:-.9,label:'D'},{x:.35,y:.1,label:'E'}],cos=n(s,'metric')===0,zero=cos&&Math.hypot(q.x,q.y)===0,a=pts.map(p=>({...p,score:cos?(zero?0:(p.x*q.x+p.y*q.y)/(Math.hypot(p.x,p.y)*Math.hypot(q.x,q.y))):dist(p,q)})).sort((a,b)=>cos?b.score-a.score:a.score-b.score),top=zero?[]:a.slice(0,n(s,'k'));return {'vector-map':{...plot('Knowledge vectors','Dimension 1','Dimension 2',[-1.1,1.1],[-1.1,1.1],[scatter('Stored vectors',C.purple,pts),scatter('Top matches',C.mint,top),line('Query',C.sky,[{x:0,y:0},q]),scatter('Query endpoint',C.sky,[q])]),note:zero?'Zero query has no cosine direction.':undefined} as ModelOutput,'vector-ranking':{kind:'table',title:cos?'Cosine similarity':'Euclidean distance',columns:['Vector','Score','Retrieved'],rows:a.map(p=>[p.label,zero?'Undefined':r(p.score),top.includes(p)?'Yes':'No'])}};
 }},
 fraction:{label:'Fraction explorer',category:'Mathematics',description:'Shade equal parts and compare equivalent fractions.',limitation:'Proper fractions and whole numbers up to one; denominator never zero.',defaults:{numerator:3,denominator:4,multiplier:2},fields:{numerator:range('Shaded parts',0,12,1),denominator:range('Equal parts',1,12,1),multiplier:range('Equivalent multiplier',1,4,1)},update:(s,field,value)=>{const v={...s,[field]:value};return {...v,numerator:Math.min(n(v,'numerator'),n(v,'denominator'))};},derive:s=>{
  const a=Math.min(n(s,'numerator'),n(s,'denominator')),b=n(s,'denominator'),m=n(s,'multiplier'),metrics=[metric('Fraction',a+'/'+b),metric('Decimal',r(a/b)),metric('Percent',pct(a/b))];return {'fraction-model':{kind:'fraction',title:'Equal parts of one whole',numerator:a,denominator:b,metrics},'fraction-equivalence':{kind:'fraction',title:'Equivalent fraction',numerator:a*m,denominator:b*m,metrics:[metric('Equivalent',a*m+'/'+b*m),metric('Same value',r(a/b))]}};
 }},
 'linear-function':{label:'Linear functions',category:'Mathematics',description:'Change slope and intercept in y = mx + b and read the graph and table.',limitation:'Cartesian line in a finite displayed window.',defaults:{slope:1,intercept:0,x:2},fields:{slope:range('Slope m',-3,3,.25),intercept:range('Intercept b',-5,5,.5),x:range('Selected x',-5,5,.5)},derive:s=>{
  const m=n(s,'slope'),b=n(s,'intercept'),x=n(s,'x'),f=(x:number)=>m*x+b;return {'function-graph':{...plot('y = mx + b','x','y',[-5,5],[-21,21],[line('Line',C.purple,[{x:-5,y:f(-5)},{x:5,y:f(5)}]),scatter('Selected point',C.mint,[{x,y:f(x)}])]),metrics:[metric('y',r(f(x))),metric('Slope',m),metric('Intercept',b)]} as ModelOutput,'function-table':{kind:'table',title:'Input/output values',columns:['x','y'],rows:[-2,-1,0,1,2,x].map(x=>[x,r(f(x))])}};
 }},
 'ohm-law':{label:'Ohm’s law circuit',category:'Physics',description:'Change ideal battery voltage and resistance; calculate current and power.',limitation:'Ideal DC resistor only, no real electrical wiring or hardware instructions.',defaults:{voltage:6,resistance:3},fields:{voltage:range('Voltage',0,12,.5,'V'),resistance:range('Resistance',1,12,.5,'Ω')},derive:s=>{
  const v=n(s,'voltage'),res=n(s,'resistance'),i=v/res,m=[metric('Current',r(i)+' A'),metric('Power',r(v*i)+' W')];return {'circuit-diagram':{kind:'circuit',title:'Ideal closed circuit',voltage:v,resistance:res,current:i,metrics:m},'circuit-graph':plot('Current versus voltage','Voltage (V)','Current (A)',[0,12],[0,12],[line('I = V/R',C.purple,[{x:0,y:0},{x:12,y:12/res}]),scatter('Operating point',C.mint,[{x:v,y:i}])])};
 }},
 'ball-motion':{label:'Ball motion under gravity',category:'Physics',description:'Explore a ball thrown vertically upward, its height and velocity over time.',limitation:'Ideal vertical motion, no air resistance; ground at starting height.',defaults:{speed:8,time:0},fields:{speed:range('Initial upward speed',2,15,.5,'m/s'),time:range('Time (fraction of flight)',0,1,.02)},derive:s=>{
  const v=n(s,'speed'),g=9.81,T=2*v/g,t=T*n(s,'time'),h=(t:number)=>Math.max(0,v*t-.5*g*t*t);return {'ball-trajectory':{...plot('Height during flight','Time (s)','Height (m)',[0,T],[0,Math.max(1,v*v/(2*g)*1.1)],[line('Height',C.sky,seq(51,i=>{const x=T*i/50;return{x,y:h(x)};})),scatter('Ball now',C.mint,[{x:t,y:h(t)}])]),metrics:[metric('Height',r(h(t))+' m'),metric('Time',r(t)+' s')]} as ModelOutput,'ball-motion-metrics':{kind:'metrics',title:'Motion values',metrics:[metric('Vertical velocity',r(v-g*t)+' m/s'),metric('Flight time',r(T)+' s'),metric('Maximum height',r(v*v/(2*g))+' m')]}};
 }},
 'coin-toss':{label:'Probability through coin trials',category:'Mathematics',description:'Run repeatable independent coin trials and compare empirical frequency against a chosen probability.',limitation:'Deterministic seeded pseudo-random experiment; finite samples vary.',defaults:{probability:.5,trials:20,seed:1},fields:{probability:range('Probability of heads',0,1,.05),trials:range('Number of trials',1,200,1),seed:range('Repeatable seed',1,20,1)},derive:s=>{
  const p=n(s,'probability'),N=n(s,'trials'),a=Array.from({length:N},(_,i)=>rand(n(s,'seed'),i)<p),heads=a.filter(Boolean).length;let count=0;return {'coin-trials':{kind:'pieces',title:'Individual outcomes',pieces:a.slice(0,60).map((h,i)=>({label:h?'H':'T',detail:String(i+1),color:h?C.mint:C.purple})),metrics:[metric('Heads',heads),metric('Tails',N-heads),metric('Trials',N)],note:N>60?'Showing first 60 outcomes.':undefined},'coin-distribution':{...plot('Running proportion of heads','Trials','Proportion',[1,Math.max(2,N)],[0,1],[line('Observed',C.mint,a.map((h,i)=>{if(h)count++;return{x:i+1,y:count/(i+1)};})),line('Expected',C.amber,[{x:1,y:p},{x:Math.max(2,N),y:p}])]),metrics:[metric('Observed',pct(heads/N)),metric('Expected',pct(p))]} as ModelOutput};
 }},
 pendulum:{label:'Simple pendulum',category:'Physics',description:'Change length, gravity and phase in the small-angle pendulum approximation.',limitation:'Ideal small-angle motion (≤ 15°), no damping or large-angle corrections.',defaults:{length:1,gravity:9.81,amplitude:10,phase:0},fields:{length:range('Length',.25,3,.25,'m'),gravity:range('Gravity',1,20,.01,'m/s²'),amplitude:range('Starting angle',1,15,1,'°'),phase:range('Time (cycles)',0,2,.02)},derive:s=>{
  const L=n(s,'length'),g=n(s,'gravity'),a=n(s,'amplitude'),p=2*Math.PI*Math.sqrt(L/g),phase=n(s,'phase'),angle=a*Math.cos(2*Math.PI*phase),metrics=[metric('Period',r(p)+' s'),metric('Angle',r(angle,1)+'°'),metric('Time',r(p*phase)+' s')];return {'pendulum-motion':{kind:'pendulum',title:'Ideal pendulum',length:L,angle,period:p,metrics},'pendulum-graph':plot('Angle over two cycles','Time (s)','Angle (degrees)',[0,2*p],[-16,16],[line('Angle',C.purple,seq(81,i=>{const x=2*p*i/80;return{x,y:a*Math.cos(2*Math.PI*x/p)};})),scatter('Current angle',C.mint,[{x:p*phase,y:angle}])])};
 }},
};

const view=(model:ExtendedModel,output:ExtendedVisualKind,label:string,description:string,controls?:string[]):ExtendedVisualSpec=>({
 model,output,label,description,category:extendedModelRegistry[model].category,controls:controls??Object.keys(extendedModelRegistry[model].fields)
});
/** Stable IDs are persisted in schema 2 assets. New entries are additive; never reuse an ID with changed semantics. */
export const extendedVisualRegistry:Record<ExtendedVisualKind,ExtendedVisualSpec>={
 'bpe-pieces':view('bpe','bpe-pieces','Learned subword pieces','Inspect how pair merges change the pieces.'),
 'bpe-merges':view('bpe','bpe-merges','Subword merge history','Inspect frequency and learned pair sequence.', ['merges']),
 'regression-fit':view('regression','regression-fit','Regression scatter and fitted line','Train a line against labeled points.'),
 'regression-loss':view('regression','regression-loss','Training loss curve','See actual MSE after each training step.',['iterations','rate']),
 'gradient-curve':view('gradient','gradient-curve','Gradient descent landscape','Trace parameter updates along a quadratic loss.'),
 'gradient-history':view('gradient','gradient-history','Gradient update history','View exact update trace.',['iterations']),
 'neuron-network':view('neuron','neuron-network','Neuron computation flow','Connect inputs, weights, sum and activation.'),
 'neuron-activation':view('neuron','neuron-activation','Activation function curve','Locate the weighted sum on its activation curve.',['activation']),
 'classification-matrix':view('classifier-eval','classification-matrix','Confusion matrix','Compare actual and predicted classes.'),
 'classification-metrics':view('classifier-eval','classification-metrics','Precision / recall / F1','Explore threshold trade-offs.'),
 'knn-map':view('knn','knn-map','Nearest-neighbor scatter map','Move a query point to inspect closest examples.'),
 'knn-votes':view('knn','knn-votes','Nearest-neighbor votes','Compare class counts.',['k']),
 'kmeans-map':view('kmeans','kmeans-map','K-means cluster map','Watch labeled centers and point assignments evolve.'),
 'kmeans-history':view('kmeans','kmeans-history','K-means inertia curve','Inspect distance-to-center loss over updates.',['iterations']),
 'chunk-documents':view('chunk-retrieval','chunk-documents','Document chunk cards','Split text and adjust overlap.',['source','size','overlap']),
 'chunk-ranking':view('chunk-retrieval','chunk-ranking','Retrieval score bars','Rank lexical matches for a question.',['query','k','budget']),
 'chunk-context':view('chunk-retrieval','chunk-context','Retrieved context builder','Inspect chosen evidence under the configured budget.',['budget','k']),
 'context-stack':view('context-budget','context-stack','Context allocation bars','Allocate an illustrative context window.'),
 'context-metrics':view('context-budget','context-metrics','Context budget status','Inspect overflow and available space.',['window']),
 'agent-trace':view('agent-workflow','agent-trace','Agent tool workflow','Advance an approved mock tool workflow.'),
 'agent-result':view('agent-workflow','agent-result','Agent observation panel','Read the deterministic mock result.',['approval','step']),
 'vector-map':view('vector-search','vector-map','Vector geometry search','Move a query and inspect retrieved vectors.'),
 'vector-ranking':view('vector-search','vector-ranking','Vector ranking table','Compare cosine and Euclidean rankings.',['metric','k']),
 'fraction-model':view('fraction','fraction-model','Fraction area strip','Shade equal parts of a whole.',['numerator','denominator']),
 'fraction-equivalence':view('fraction','fraction-equivalence','Equivalent fractions','Change the multiplier while preserving the value.',['multiplier']),
 'function-graph':view('linear-function','function-graph','Linear function graph','Manipulate slope and intercept.'),
 'function-table':view('linear-function','function-table','Function values table','Inspect y at sampled x values.',['x']),
 'circuit-diagram':view('ohm-law','circuit-diagram','Ideal DC circuit','Change voltage and resistance to calculate current.'),
 'circuit-graph':view('ohm-law','circuit-graph','Current–voltage graph','Compare the resistor’s linear response.',['resistance']),
 'ball-trajectory':view('ball-motion','ball-trajectory','Vertical motion curve','Trace an ideal ball’s height through time.'),
 'ball-motion-metrics':view('ball-motion','ball-motion-metrics','Vertical motion metrics','Inspect height, velocity and flight duration.'),
 'coin-trials':view('coin-toss','coin-trials','Coin outcome sequence','Run seeded trials and inspect outcomes.'),
 'coin-distribution':view('coin-toss','coin-distribution','Empirical probability graph','Compare observed frequency with expectation.'),
 'pendulum-motion':view('pendulum','pendulum-motion','Pendulum motion visual','Inspect ideal pendulum length and phase.'),
 'pendulum-graph':view('pendulum','pendulum-graph','Pendulum angle graph','Connect period and oscillation.'),
};
export function validateExtendedModel(model:ExtendedModel,value:unknown):ExperimentState{
 const spec=extendedModelRegistry[model];
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid model state.');
 const v=value as ExperimentState,keys=Object.keys(spec.defaults);
 if(Object.keys(v).length!==keys.length||keys.some(k=>!Object.hasOwn(v,k)))throw Error('Invalid model state fields.');
 for(const key of keys){
  const f=spec.fields[key],x=v[key];
  if(f.type==='text'){if(typeof x!=='string'||x.length>f.maxLength)throw Error('Invalid '+f.label+'.');continue;}
  if(typeof x!=='number'||!Number.isFinite(x))throw Error('Invalid '+f.label+'.');
  if(f.type==='select'){if(!Number.isInteger(x)||x<0||x>=f.options.length)throw Error('Invalid '+f.label+'.');}
  else if(x<f.min||x>f.max||((f.type==='step'||f.integer)&&!Number.isInteger(x)))throw Error('Invalid '+f.label+'.');
 }
 if(model==='fraction'&&Number(v.numerator)>Number(v.denominator))throw Error('Invalid fraction: shaded parts exceed equal parts.');
 return Object.fromEntries(keys.map(k=>[k,v[k]]));
}
export function updateExtendedModel(model:ExtendedModel,s:ExperimentState,field:string,value:string|number):ExperimentState{
 const spec=extendedModelRegistry[model],f=spec.fields[field];if(!Object.hasOwn(spec.fields,field)||!f||typeof value!==typeof s[field])throw Error('Unknown model input.');
 // Validate the requested field before cross-field normalization; do not silently accept out-of-range values.
 if(f.type==='text'){if(typeof value!=='string'||value.length>f.maxLength)throw Error('Invalid model input.');}
 else if(typeof value!=='number'||!Number.isFinite(value)||(f.type==='select'?(!Number.isInteger(value)||value<0||value>=f.options.length):(value<f.min||value>f.max||((f.type==='step'||f.integer)&&!Number.isInteger(value)))))throw Error('Invalid model input.');
 return validateExtendedModel(model,spec.update?spec.update(s,field,value):{...s,[field]:value});
}
