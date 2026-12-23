import type { Animation,Element,Frame } from '../../../contracts/animation';
import type { InteractiveDefinition,InteractiveFormat,FormativeCheck,LearningChapter,VisualKind,LearningVisual,LessonPlan,ChapterPlan } from '../../../contracts/interactiveAsset';
import { defaultExperimentState,experimentLabels,attentionRow,attentionTokens,softmax } from './models';
import { validateInteractiveDefinition } from './validation';
import { makeVisual,initialModels,teacherFields } from './registry';

export const flagshipCollection='Become an AI Engineer in 2027';
const palette=['#bba4ff','#70e5d1','#74afff','#f7c878','#fc93c9','#b69aff'];
type Stage={title:string;description:string;visual:Omit<Element,'id'|'opacity'>[]};
const box=(type:Element['type'],x:number,y:number,w:number,h:number,extra:Partial<Element>={}):Omit<Element,'id'|'opacity'>=>({type,x,y,w,h,...extra});
const node=(x:number,y:number,w:number,h:number,text:string,fill='#b69aff')=>box('Node',x,y,w,h,{text,fill});
const flow=(x:number,y:number,x2:number,y2:number,fill='#70e5d1')=>box('DataFlow',x,y,0,0,{x2,y2,fill});
/** Single persistent 640×360 world with a stage rail, animated local objects and deterministic transforms. */
export function makeStory(title:string, stages:Stage[], secondsPerStage=6):Animation {
 const duration=stages.length*secondsPerStage, elements:Element[]=[],actions:Frame[]=[];
 const width=600/stages.length;
 stages.forEach((s,i)=>{
  const start=i*secondsPerStage,end=start+secondsPerStage,fill=palette[i%palette.length],x=20+i*width;
  elements.push({id:'rail-'+i,...node(x,18,width-8,37,s.title,'#71809f')});
  elements.push({id:'active-'+i,...node(x,18,width-8,37,s.title,fill),opacity:i===0?1:0});
  actions.push({target:'active-'+i,at:start,duration:.25,to:{opacity:1}});
  if(i<stages.length-1)actions.push({target:'active-'+i,at:end-.3,duration:.3,to:{opacity:0}});
  if(i<stages.length-1)elements.push({id:'wire-'+i,type:'line',x:x+width-8,y:36,x2:x+width,y2:36,stroke:'#778ab0'});
  for(const [j,visual] of s.visual.entries()){
   const id='stage-'+i+'-'+j;
   elements.push({id,...visual,opacity:i===0?1:0,...(visual.start!==undefined?{start:start+visual.start}:{})});
   actions.push({target:id,at:start+.1+j*.08,duration:.4,to:{opacity:1}});
   if(i<stages.length-1)actions.push({target:id,at:end-.35,duration:.35,to:{opacity:0}});
  }
  elements.push({id:'label-'+i,type:'text',x:320,y:320,size:15,fill,opacity:i===0?1:0,text:s.title});
  actions.push({target:'label-'+i,at:start+.1,duration:.3,to:{opacity:1}});
  if(i<stages.length-1)actions.push({target:'label-'+i,at:end-.3,duration:.3,to:{opacity:0}});
 });
 return {title,chapters:stages.map((s,i)=>({at:i*secondsPerStage,title:s.title,description:s.description})),
  scenes:[{title,description:'Connected animated journey',duration,elements,actions}]};
}
const ragStory=makeStory('Inside RAG',[
 {title:'Ingest',description:'Collect trusted external documents. The language model is not retrained.',visual:[
  box('Document',48,115,158,125,{text:'AI roadmap',fill:'#74afff'}),box('Document',241,115,158,125,{text:'RAG guide',fill:'#bba4ff'}),box('Document',434,115,158,125,{text:'Python guide',fill:'#70e5d1'})]},
 {title:'Chunk',description:'Split documents into passages that are small enough to retrieve and include in a prompt.',visual:[
  box('Document',35,125,165,138,{text:'AI roadmap',fill:'#74afff'}),flow(200,190,332,190),box('ChunkGroup',333,100,270,182,{labels:['Python & APIs','LLM fundamentals','Build and evaluate RAG'],start:0,effectDuration:3,fill:'#bba4ff'})]},
 {title:'Embed',description:'An embedding model maps each passage to a numerical vector; these short vectors are illustrative.',visual:[
  box('Document',29,126,135,125,{text:'Python & APIs',fill:'#74afff'}),flow(164,185,211,185),node(211,145,155,80,'Embedding model'),flow(366,185,416,185),box('Vector',416,133,196,100,{values:[.9,.5,.1],start:0,effectDuration:3,fill:'#70e5d1'})]},
 {title:'Index',description:'Store vectors alongside source passages and metadata. The map is a conceptual illustration, not a measured projection.',visual:[
  box('VectorSpace',67,85,506,200,{labels:['Python','Roadmap','RAG','Testing','APIs','Evaluation'],values:[0,0,0,0,0,0],start:0,effectDuration:3,fill:'#74afff'})]},
 {title:'Query',description:'Convert the learner’s question into a vector using the same embedding space.',visual:[
  node(35,130,190,66,'How to become an AI engineer?','#bba4ff'),flow(225,163,275,163),node(275,130,130,66,'Embed query'),flow(405,163,450,163),box('Vector',450,125,160,92,{values:[.91,.53,.08],start:0,effectDuration:3,fill:'#70e5d1'})]},
 {title:'Retrieve',description:'Rank stored vectors by similarity. The experiment below calculates cosine similarity for toy vectors.',visual:[
  box('VectorSpace',65,88,510,199,{labels:['Python','Roadmap','RAG','Testing','APIs','Evaluation'],values:[1,1,0,0,0,0],start:0,effectDuration:2,fill:'#70e5d1'})]},
 {title:'Context',description:'Combine instructions, selected passages and the original question within a context budget.',visual:[
  box('PromptBuilder',116,103,408,151,{labels:['Answer using the supplied evidence','Roadmap: Python, APIs, LLMs and RAG','Question: How do I become an AI engineer?'],start:0,effectDuration:4,fill:'#bba4ff'})]},
 {title:'Generate',description:'The LLM generates an answer token by token. This is a simulated response with a supporting source, not a live model.',visual:[
  node(24,150,140,69,'Augmented prompt','#74afff'),flow(164,186,205,186),box('NeuralNetwork',205,128,118,113,{fill:'#bba4ff'}),flow(323,186,355,186),box('StreamingText',355,118,265,139,{labels:['Learn Python and APIs.','Study LLM fundamentals.','Build and evaluate a RAG app.','Source: AI roadmap'],start:0,effectDuration:5,fill:'#70e5d1'})]},
],6);
const llmStory=makeStory('Inside an LLM',[
 {title:'Input',description:'The system receives a prompt. Text is not directly consumed as meaning by the neural network.',visual:[node(120,122,400,100,'Explain how solar energy works','#74afff')]},
 {title:'Tokens',description:'A tokenizer maps text to token IDs. Token boundaries depend on the chosen tokenizer.',visual:[box('TokenSequence',44,146,552,58,{labels:['Explain',' how',' solar',' energy',' works'],start:0,effectDuration:3,fill:'#bba4ff'})]},
 {title:'Vectors',description:'The model looks up learned embeddings and combines them with position information.',visual:[box('Vector',35,125,250,120,{text:'Token embedding',values:[.65,.12,-.31,.88],start:0,effectDuration:3,fill:'#74afff'}),flow(285,180,350,180),box('Vector',350,125,250,120,{text:'Position-aware state',values:[.75,.15,-.2,.91],start:0,effectDuration:3,fill:'#70e5d1'})]},
 {title:'Transformer',description:'Repeated attention and feed-forward layers build contextual representations.',visual:[box('AttentionMatrix',28,89,270,200,{labels:attentionTokens,values:attentionTokens.flatMap((_,i)=>attentionRow(i).weights),start:0,effectDuration:3,fill:'#bba4ff'}),flow(301,183,355,183),box('NeuralNetwork',371,110,225,157,{fill:'#74afff'})]},
 {title:'Predict',description:'The output layer produces logits. Softmax gives a probability distribution over possible next tokens.',visual:[box('BarChart',90,106,465,180,{labels:['Solar','Energy','The','Light'],values:softmax([2.7,1.5,.6,.1]),start:0,effectDuration:3,fill:'#70e5d1'})]},
 {title:'Generate',description:'Select a token, append it, and repeat until a stopping condition. The generated response can contain mistakes.',visual:[box('StreamingText',75,111,490,154,{labels:['Solar panels convert sunlight','into electrical energy.','The answer grows token by token.'],start:0,effectDuration:5,fill:'#70e5d1'})]},
],6);
const transformerStory=makeStory('Inside a Transformer',[
 {title:'Embed',description:'Convert tokens to vectors and add information about position.',visual:[box('TokenSequence',30,109,580,45,{labels:attentionTokens,start:0,effectDuration:2,fill:'#bba4ff'}),box('Vector',166,170,308,100,{values:[.1,.6,-.2,.8],start:1,effectDuration:3,fill:'#74afff'})]},
 {title:'Q K V',description:'Learned projections produce query, key and value vectors for each token.',visual:[node(35,145,110,65,'Token state','#74afff'),flow(145,177,197,177),box('Vector',197,94,410,75,{text:'Query',values:[.8,.2],start:0,effectDuration:2,fill:'#bba4ff'}),box('Vector',197,180,190,90,{text:'Key',values:[.65,.45],start:1,effectDuration:2,fill:'#70e5d1'}),box('Vector',414,180,190,90,{text:'Value',values:[.5,.9],start:2,effectDuration:2,fill:'#f7c878'})]},
 {title:'Attention',description:'Scale query-key dot products, mask future tokens in a decoder, apply softmax, and weight the values.',visual:[box('AttentionMatrix',155,69,330,237,{labels:attentionTokens,values:attentionTokens.flatMap((_,i)=>attentionRow(i).weights),start:0,effectDuration:2,fill:'#bba4ff'})]},
 {title:'FFN + residuals',description:'Attention output and position-wise feed-forward transformations are combined through residual connections and normalization (ordering varies by architecture).',visual:[node(30,125,160,74,'Attention output','#74afff'),flow(190,162,242,162),node(242,125,160,74,'Residual + norm'),flow(402,162,454,162),node(454,125,158,74,'Feed-forward','#70e5d1'),box('NeuralNetwork',260,213,120,75,{fill:'#bba4ff'})]},
 {title:'Repeat',description:'Stack multiple transformer layers; the final representation can be projected into vocabulary logits.',visual:[node(38,130,150,90,'Layer 1','#74afff'),flow(188,175,243,175),node(243,130,150,90,'Layer 2'),flow(393,175,448,175),node(448,130,150,90,'Layer N','#70e5d1')]},
],7);
const applicationStory=makeStory('Build an AI application',[
 {title:'User goal',description:'Define a real task, constraints, privacy requirements and acceptance tests before choosing a model.',visual:[node(80,123,480,98,'College learning assistant','#74afff')]},
 {title:'Orchestrate',description:'Your application validates input, constructs a prompt and routes work to retrieval or tools.',visual:[node(28,133,158,74,'User question','#74afff'),flow(186,170,242,170),node(242,133,158,74,'Application logic'),flow(400,170,455,170),node(455,133,157,74,'Retrieve / tools','#70e5d1')]},
 {title:'Ground',description:'Build context from authorized evidence, preserve source metadata, and call the model.',visual:[box('PromptBuilder',124,96,392,159,{labels:['System instructions','Authorized source passages','Student question'],start:0,effectDuration:3,fill:'#bba4ff'})]},
 {title:'Evaluate',description:'Test retrieval precision and recall, grounded answers and failure handling on a held-out dataset.',visual:[box('BarChart',74,108,490,166,{labels:['Precision','Recall','Coverage'],values:[.8,.8,1],start:0,effectDuration:3,fill:'#70e5d1'}),{type:'text',x:320,y:290,text:'Illustrative targets — measure in the experiment',size:13,fill:'#bba4ff'}]},
 {title:'Improve',description:'Inspect errors and iterate. Monitor latency, cost and quality after release.',visual:[node(28,132,158,78,'Measure','#74afff'),flow(186,171,242,171),node(242,132,158,78,'Analyze errors'),flow(400,171,455,171),node(455,132,157,78,'Improve','#70e5d1')]},
],7);
const check=(question:string,options:string[],correct:number,feedback:string):FormativeCheck=>({question,options,correct,feedback});
const ch=(id:string,title:string,description:string,visuals:VisualKind[],extra:Partial<LearningChapter>={}):LearningChapter=>({id,title,description,duration:12,layout:'stack',visuals:visuals.map((v,i)=>makeVisual(v,id+'-v'+i)),...extra});
const diagram=(id:string,title:string,description:string,labels:string[]):LearningChapter=>ch(id,title,description,['diagram'],{visuals:[{...makeVisual('diagram',id+'-diagram'),labels}]});
const storyChapter=(id:string,story:Animation,description:string):LearningChapter=>ch(id,story.title,description,[],{duration:story.scenes.reduce((n,s)=>n+s.duration,0),visuals:[{...makeVisual('svg-story',id+'-story'),story}]});
function asset(title:string,description:string,objective:string,chapters:LearningChapter[],audience='College beginners',subject='AI & Computer Science',format:InteractiveFormat='interactive-story'):InteractiveDefinition{
 return validateInteractiveDefinition({schemaVersion:'2',title,description,objective,format,subject,audience,collection:subject==='AI & Computer Science'?flagshipCollection:subject,chapters,models:initialModels(chapters)});
}
const llm=asset('How an LLM Reads a Sentence','Follow your own sentence from tokens to vectors, causal attention and generated text.','Explain the decoder pipeline and experiment with each representation.',[
 diagram('overview','From sentence to prediction','An LLM transforms text into numerical representations, computes context, predicts the next token, and repeats. This journey uses tiny educational models, not pretrained LLM weights.',['Sentence','Tokens','Vectors','Attention','Prediction']),
 ch('tokenize','Break into tokens','Enter a sentence. Compare a small greedy subword vocabulary, whole pieces and character splitting. Real tokenizers have learned vocabularies and frequently combine spaces with words.',['sentence-input','token-strip']),
 ch('embed','Turn tokens into vectors','Every token receives a numeric representation. Here the numbers are deterministic toy vectors, not learned semantic embeddings. Your sentence carries forward.',['token-vectors']),
 ch('attend','Build context with self-attention','Select a token to see how much weight it assigns to itself and previous tokens. We compute scaled dot products and softmax; later positions are masked. This toy uses the same vector for Q, K and V rather than learned projections.',['token-attention']),
 ch('predict','Predict the next token','Change temperature and compare the distribution. The teaching model uses synthetic prompt-conditioned logits, not the attention output or a trained language model.',['token-generation']),
 ch('generate','Repeat to generate','Sample again to append another token. Each new probability distribution is conditioned on the growing toy prompt.',['token-generation']),
 ch('quiz','Check your understanding','Explain the pipeline in your own words, then answer this question.',[],{check:check('What does an autoregressive decoder predict next?',['A whole answer in a single calculation','A probability distribution over the next token','A source document'],1,'It predicts one token, appends it and repeats.')})
]);
const fruit=asset('How Machines Learn','A fruit detective adventure: teach a machine to recognize apples and bananas.','Discover how examples, training, predictions and feedback work together.',[
 diagram('meet','Meet your fruit detective','A machine does not automatically know what an apple looks like. Let us teach it with examples.',['Look at fruit','Give it a name','Learn a pattern','Guess a new fruit']),
 ch('label','Teach with examples','Tap Apple or Banana for each fruit. Try an incorrect label later and see what happens.',['fruit-label']),
 ch('train','Let the machine learn','Press Train. The machine calculates the average shape of the apples and bananas you labeled.',['fruit-train']),
 ch('test','Test a new fruit','Choose a new fruit. The machine guesses the class with the closest learned average. Can you fool it?',['fruit-test']),
 ch('feedback','Learn from mistakes','Correct the labels if needed, then train again. The machine uses the updated examples only after training.',['fruit-feedback','fruit-test']),
 ch('review','What did we discover?','Learning depends on good examples. Even a trained machine can make mistakes.',[],{check:check('What helps the machine improve?',['Good examples and correcting mistakes','Giving it a bigger screen','Never testing it'],0,'Correct examples and testing help us find and fix mistakes.')})
],'Primary school');
const solo=(id:string,title:string,description:string,objective:string,kind:VisualKind,question:FormativeCheck)=>asset(title,description,objective,[ch(id,title,description,[kind],{check:question})],undefined,undefined,'simulation');
export const flagshipAssets:ReadonlyArray<{key:string;definition:InteractiveDefinition}>=[
 {key:'llm',definition:llm},{key:'tokenizer',definition:asset('Tokenizer Playground','Experiment with token boundaries and token modes.','Compare words, characters and toy subword tokens.',[ch('tokenizer','Tokenizer Playground','Type your own sentence and select a tokenization mode.',['sentence-input','token-strip'],{check:check('Are tokens always words?',['Yes','No, they may be smaller pieces'],1,'Tokens depend on vocabulary and algorithm.')})],undefined,undefined,'simulation')},
 {key:'machines',definition:fruit},
 {key:'embeddings',definition:solo('embeddings','Embedding Explorer','Choose a query and explore cosine similarity using illustrative 2D semantic vectors.','Understand vector alignment.','embeddings',check('What does cosine similarity compare?',['Vector direction','Text length'],0,'Cosine similarity compares direction.'))},
 {key:'transformer',definition:asset('Inside a Transformer','See attention and the repeated layers of a decoder transformer.','Explain causal self-attention.',[storyChapter('architecture',transformerStory,'Watch the decoder architecture.'),ch('attention','Inspect attention','Select a query token and inspect the causal mask and computed weighted value.',['attention'],{check:check('What is masked?',['Future positions','Earlier positions'],0,'Future positions must remain hidden.')})])},
 {key:'next-token',definition:solo('next','Next-Token Prediction','Choose a prompt, vary temperature and sample a token from fixed toy logits.','Understand softmax and sampling.','next-token',check('What does higher temperature generally do?',['Flattens probabilities','Trains the model'],0,'It reduces differences in scaled logits.'))},
 {key:'rag',definition:asset('Inside RAG','A continuous 48-second visual journey, then an interactive retrieval experiment.','Explain ingestion, chunking, embedding, retrieval, context assembly and generation.',[storyChapter('rag-story',ragStory,'Watch documents transform into grounded context and a simulated answer.'),ch('retrieve','Explore retrieval','Change the query, top-k and evidence budget. Compare evidence with a toy extractive answer.',['rag'],{check:check('What does retrieval add?',['New model weights','Relevant evidence in the prompt'],1,'RAG supplies evidence; it does not guarantee correctness.')})])},
 {key:'evaluation',definition:asset('Build an AI Application','Design, ground, evaluate and improve an AI assistant.','Measure retrieval precision and recall.',[storyChapter('application',applicationStory,'Trace the engineering workflow.'),ch('measure','Measure retrieval','Adjust top-k and the similarity threshold on three labeled queries.',['evaluation'],{check:check('Why test on held-out questions?',['Estimate performance on new examples','Guarantee correctness'],0,'Testing estimates performance, not guarantees.')})])},
 {key:'rectangle',definition:asset('Explore Rectangle Area','Change width and height and count the square units.','Understand area as width times height.',[ch('area','Explore area','Change both sides and count the squares.',['rectangle-area'])],'Secondary school','Mathematics','simulation')},
 {key:'learn-bpe',definition:asset('How a Tokenizer Learns its Vocabulary','Train a tiny subword vocabulary by merging frequent pairs.','Distinguish character splitting and learned subword merges.',[ch('pieces','Start from characters','Change the small corpus and learn repeated adjacent pairs.',['bpe-pieces']),ch('merges','Inspect merge history','Continue merging and compare remaining pieces.',['bpe-merges'])])},
 {key:'regression',definition:asset('Train a Machine Learning Model','Explore loss, gradient descent and learned linear regression.','Explain how parameter updates minimize error.',[ch('gradient','Move down the loss landscape','Choose a learning rate and take gradient steps.',['gradient-curve','gradient-history']),ch('fit','Train a line from examples','Press Train one step; observe the learned line move toward the points.',['regression-fit']),ch('loss','Read the training curve','Continue training and compare the measured loss.',['regression-loss'],{check:check('What does training change?',['Model parameters','The labels automatically'],0,'Training updates parameters to reduce the loss.')})])},
 {key:'neuron',definition:asset('Inside an Artificial Neuron','Explore inputs, weights, bias and nonlinear activation.','Calculate a weighted sum and activation output.',[ch('neuron','Make a prediction','Adjust the inputs and weights. Follow the computation.',['neuron-network']),ch('activation','Explore nonlinear activation','Select an activation and compare its output curve.',['neuron-activation'])])},
 {key:'neighbors',definition:asset('From Nearest Neighbors to Clustering','Compare supervised classification with unsupervised clustering.','Distinguish KNN and K-means.',[ch('knn','Classify with labeled neighbors','Move the query point, change k and inspect votes.',['knn-map','knn-votes']),ch('cluster','Discover clusters without labels','Change the number of clusters and update centers.',['kmeans-map','kmeans-history'])])},
 {key:'classifier-metrics',definition:asset('Evaluate an AI Classifier','Explore how a decision threshold affects errors and metrics.','Calculate precision, recall, F1 and accuracy.',[ch('matrix','Inspect the confusion matrix','Change the cutoff and count correct and incorrect predictions.',['classification-matrix']),ch('metrics','Compare metrics','Observe precision and recall trade-offs.',['classification-metrics'])])},
 {key:'rag-engineering',definition:asset('Build a Retrieval and Context Pipeline','Change source documents, retrieve evidence and fit a context budget.','Understand chunk size, ranking, evidence budget and context window.',[ch('chunk','Split a source document','Edit the source, vary chunk size and overlap.',['chunk-documents']),ch('rank','Retrieve relevant chunks','Type a search query and inspect lexical similarity.',['chunk-ranking']),ch('context','Assemble context','Limit the evidence budget and read the chosen evidence.',['chunk-context']),ch('budget','Manage a context window','Change illustrative input and output token allocations.',['context-stack','context-metrics'])])},
 {key:'vector-search',definition:asset('Vector Search Explorer','Compare two distance measures on a toy vector space.','Explain cosine similarity and Euclidean distance.',[ch('map','Move a query vector','Change both coordinates and top K.',['vector-map']),ch('rank','Compare ranking methods','Select cosine similarity or Euclidean distance.',['vector-ranking'])])},
 {key:'agent',definition:asset('Inside a Tool-Using AI Agent','Follow a mock agent from request to tool approval, observation and response.','Explain authorization, tool results and the execution loop.',[ch('trace','Advance the controlled workflow','Select a task, advance, approve the mock tool and continue.',['agent-trace']),ch('result','Inspect the observation','See how the result supports the response. No external tool runs.',['agent-result'])])},
 {key:'fractions',definition:asset('Fractions and Equivalent Fractions','Shade parts and discover equivalent fractions.','Identify fractions and equal-valued representations.',[ch('parts','Part of a whole','Change shaded and equal parts.',['fraction-model']),ch('equivalent','Same value, different parts','Change the multiplier.',['fraction-equivalence'])],'Primary school','Mathematics','simulation')},
 {key:'functions',definition:asset('Explore Linear Functions','Connect changing slope and intercept with a graph and value table.','Interpret y = mx + b.',[ch('graph','Move the line','Adjust slope and intercept.',['function-graph']),ch('table','Read the rule','Inspect the input and output values.',['function-table'])],'Secondary school','Mathematics','simulation')},
 {key:'probability',definition:asset('Probability by Experiment','Compare coin trial frequency with theoretical probability.','Distinguish an estimate from probability.',[ch('trial','Run coin trials','Change probability, seed and trial count.',['coin-trials']),ch('frequency','Observe the running frequency','Compare observed and expected proportions.',['coin-distribution'])],'Secondary school','Mathematics','simulation')},
 {key:'circuits',definition:asset('Current, Voltage and Resistance','Explore an ideal DC resistor.','Apply Ohm’s law and calculate power.',[ch('circuit','Change the circuit properties','Set voltage and resistance and inspect current.',['circuit-diagram']),ch('relationship','Graph the relationship','Compare resistor values on the current-voltage graph.',['circuit-graph'])],'Secondary school','Physics','simulation')},
 {key:'motion',definition:asset('Motion and Oscillation','Explore ideal vertical ball motion and the small-angle pendulum.','Connect motion, acceleration, gravity and period.',[ch('ball','Ball in vertical flight','Change the initial upward speed and time.',['ball-trajectory','ball-motion-metrics']),ch('pendulum','Explore a pendulum','Change length, gravity and phase to inspect the period.',['pendulum-motion','pendulum-graph'])],'Secondary school','Physics','simulation')},

];
export function planFromDefinition(def:InteractiveDefinition):LessonPlan{return {title:def.title,description:def.description,chapters:def.chapters.map(c=>({title:c.title,description:c.description,visuals:c.visuals.map(v=>v.kind)}))};}
export function chapterFromPlan(plan:ChapterPlan,id:string):LearningChapter{return ch(id,plan.title,plan.description,plan.visuals);}
export function draftFromChapters(title:string,description:string,subject:string,audience:string,objective:string,chapters:LearningChapter[],previous:InteractiveDefinition['models']={}):InteractiveDefinition{
 return {schemaVersion:'2',format:chapters.some(c=>c.visuals.some(v=>v.kind==='diagram'||v.kind==='svg-story'))?'interactive-story':'simulation',title,description,subject,audience,objective,collection:'',chapters,models:initialModels(chapters,previous)};
}
