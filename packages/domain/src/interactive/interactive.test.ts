import {describe,it,expect} from 'vitest';
import {flagshipAssets,draftFromChapters,chapterFromPlan} from './flagship';
import {parseInteractiveJson,validateInteractiveDefinition,validateTeacherNotes} from './validation';
import {attentionRow,embeddingRank,nextToken,retrieve,evaluation,tokenize,softmax,validateExperimentState} from './models';
import {initialModels,sentenceTokens,tokenVectors,tokenAttention,tokenGeneration,defaults,fruitResult,updateModel,setFruitLabel} from './registry';
import {interactiveCapabilities} from '../../../contracts/interactiveAsset';
const rag=()=>structuredClone(flagshipAssets.find(x=>x.key==='rag')!.definition);
describe('P03.1 data-only chapter journeys',()=>{
 it('validates the fresh templates and preserves the continuous RAG timeline',()=>{
  expect(flagshipAssets).toHaveLength(22);
  for(const {definition} of flagshipAssets)expect(parseInteractiveJson(JSON.stringify(definition))).toEqual(definition);
  const story=rag().chapters[0].visuals[0].story!;expect(story.scenes).toHaveLength(1);expect(story.scenes[0].duration).toBe(48);expect(story.chapters).toHaveLength(8);
 });
 it('supports subject-neutral manual chapters and multiple models',()=>{
  const c=chapterFromPlan({title:'Area and text',description:'Try both visualizations.',visuals:['rectangle-area','token-strip']},'chapter');
  const asset=draftFromChapters('Area','Area and text','Mathematics','Primary school','Calculate area',[c]);
  expect(validateInteractiveDefinition(asset).models).toHaveProperty('rectangle-area');
  expect(Object.keys(asset.models)).toEqual(['rectangle-area','sentence']);
  expect(initialModels([])).toEqual({});
 });
 it('rejects legacy schema, code, unsupported models, bad numbers, malformed timelines and unknown fields',()=>{
  expect(()=>validateInteractiveDefinition({...rag(),schemaVersion:'1'})).toThrow();
  expect(()=>validateInteractiveDefinition({...rag(),script:'alert(1)'})).toThrow();
  expect(()=>validateInteractiveDefinition({...rag(),models:{...rag().models,unknown:{}}})).toThrow();
  expect(()=>validateInteractiveDefinition({...rag(),models:{}})).toThrow();
  expect(()=>validateExperimentState('rag',{query:0,k:5,budget:80})).toThrow();
  expect(()=>validateExperimentState('rag',{query:0,k:1,budget:NaN})).toThrow();
  const invalid=rag();invalid.chapters[0].visuals[0].story!.scenes[0].actions[0].target='not-found';expect(()=>validateInteractiveDefinition(invalid)).toThrow();
  const time=rag();time.chapters[0].duration=4;expect(()=>validateInteractiveDefinition(time)).toThrow();
  const field=rag();Object.assign(field.chapters[0].visuals[0].story!.scenes[0].elements[0],{onClick:'execute'});expect(()=>validateInteractiveDefinition(field)).toThrow();
  expect(()=>parseInteractiveJson('{bad}')).toThrow();expect(()=>validateTeacherNotes('x'.repeat(5001))).toThrow();
 });
 it('reports model capabilities and chapter navigation',()=>{
  const token=flagshipAssets.find(x=>x.key==='tokenizer')!.definition;
  expect(interactiveCapabilities(token)).toContain('text');expect(interactiveCapabilities(token)).toContain('parameter');expect(interactiveCapabilities(token)).toContain('seek');
  expect(interactiveCapabilities(rag())).toContain('parameter');expect(interactiveCapabilities(rag())).not.toContain('text');
 });
 it('recalculates the token stream, vectors, causal attention and next token sampling from the same model state',()=>{
  const s={...defaults.sentence,text:'AI engineers learn'};
  expect(sentenceTokens(s).map(t=>t.text).join('')).toBe(s.text);
  expect(sentenceTokens({...s,mode:2}).length).toBe(s.text.length);
  expect(tokenVectors(s).map(t=>t.text)).toEqual(sentenceTokens(s).filter(t=>t.kind!=='space').map(t=>t.text));
  const a=tokenAttention(s);a.rows.forEach((row,i)=>{expect(row.reduce((x,y)=>x+y,0)).toBeCloseTo(1);expect(row.slice(i+1).every(x=>x===0)).toBe(true);});
  expect(tokenGeneration({...s,seed:3}).generated).toHaveLength(3);
  expect(tokenGeneration({...s,seed:3})).toEqual(tokenGeneration({...s,seed:3}));
  expect(tokenize('elephant').length).toBeLessThan(8);
 });
 it('only trains with both classes, preserves learned weights until retraining, and predicts from learned feature centers',()=>{
  let state={...defaults.fruit};
  expect(()=>updateModel('fruit',state,'train',1)).toThrow();
  for(let i=0;i<6;i++)state=updateModel('fruit',state,'labels',setFruitLabel(Number(state.labels),i,i<3?1:2));
  state=updateModel('fruit',state,'train',1);expect(fruitResult(state).prediction).toBe(1);
  state=updateModel('fruit',state,'test',1);expect(fruitResult(state).prediction).toBe(2);
  const changed=updateModel('fruit',state,'labels',setFruitLabel(Number(state.labels),0,2));
  expect(fruitResult(changed).stale).toBe(true);expect(fruitResult(changed).centers).toEqual(fruitResult(state).centers);
  expect(fruitResult(updateModel('fruit',changed,'train',1)).centers).not.toEqual(fruitResult(state).centers);
  expect(()=>updateModel('fruit',state,'trained',0)).toThrow();
 });
 it('preserves input text in tokenization and computes semantic similarity, causal attention and stable softmax',()=>{
  const input='AI engineers build systems. বাংলা!';
  expect(tokenize(input).map(t=>t.text).join('')).toBe(input);
  expect(embeddingRank(0)[0].group).toBe('Programming');expect(embeddingRank(1)[0].group).toBe('Sports');
  const row=attentionRow(3);expect(row.weights[4]).toBe(0);expect(row.weights.reduce((a,b)=>a+b,0)).toBeCloseTo(1);
  expect(softmax([1000,1001]).reduce((a,b)=>a+b,0)).toBeCloseTo(1);
 });
 it('temperature and deterministic sample seeds alter next-token distribution',()=>{
  expect(nextToken(1,.2,0).probs[0]).toBeGreaterThan(nextToken(1,2,0).probs[0]);
  expect(nextToken(1,1,42)).toEqual(nextToken(1,1,42));
  expect(new Set(Array.from({length:40},(_,i)=>nextToken(1,2,i+1).selected)).size).toBeGreaterThan(1);
 });
 it('retrieval obeys k, budget and evidence; evaluation remains bounded',()=>{
  const output=retrieve(1,2,120);expect(output.source).toBe('RAG Guide');expect(output.context.length).toBe(2);
  const limited=retrieve(1,1,12);expect(limited.source).toBeNull();expect(limited.used).toBeLessThanOrEqual(12);
  const e=evaluation(2,.7);expect(e.precision).toBeGreaterThanOrEqual(0);expect(e.recall).toBeLessThanOrEqual(1);
 });
});
