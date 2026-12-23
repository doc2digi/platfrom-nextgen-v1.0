import {describe,it,expect} from 'vitest';
import {extendedModels,extendedVisualKinds,learningModels,visualKinds} from '../../../contracts/interactiveAsset';
import {extendedModelRegistry,extendedVisualRegistry,validateExtendedModel,updateExtendedModel,bpeHistory,regressionFit,gradientPath,kmeansRun,chunkRetrieval,classifierMetrics} from './extendedModels';
import {defaults,teacherFields,visualRegistry,generationRegistry,generationModelSettings,updateModel} from './registry';
import {validatePlan,validateInteractiveDefinition} from './validation';
import {chapterFromPlan,draftFromChapters,flagshipAssets} from './flagship';
import type {ExperimentState} from './models';
const finite=(v:unknown):boolean=>typeof v==='number'?Number.isFinite(v):Array.isArray(v)?v.every(finite):v&&typeof v==='object'?Object.values(v).every(finite):true;
describe('P03.2 registered models and reusable visualization outputs',()=>{
 it('has complete model/visual registrations, every output derives finite data, and each visual is a valid chapter',()=>{
  expect(learningModels).toHaveLength(26);expect(visualKinds).toHaveLength(53);
  for(const model of extendedModels){const spec=extendedModelRegistry[model];expect(validateExtendedModel(model,spec.defaults)).toEqual(spec.defaults);expect(Object.keys(spec.fields).sort()).toEqual(Object.keys(spec.defaults).sort());expect(finite(spec.derive(spec.defaults))).toBe(true);}
  for(const kind of extendedVisualKinds){
   const v=extendedVisualRegistry[kind],model=extendedModelRegistry[v.model];
   expect(model.derive(model.defaults)[v.output]).toBeDefined();expect(v.controls.every(k=>Object.hasOwn(model.fields,k))).toBe(true);
   const chapter=chapterFromPlan({title:v.label,description:v.description,visuals:[kind]},'test');
   const def=draftFromChapters(v.label,v.description,'Test','Learners',v.description,[chapter]);
   expect(validateInteractiveDefinition(def).models[v.model]).toEqual(model.defaults);
  }
  expect(Object.keys(visualRegistry).sort()).toEqual([...visualKinds].sort());
 });
 it('validates every model at input boundaries; rejects unknown, non-finite, wrong-type and out-of-range values',()=>{
  for(const m of extendedModels){
   const spec=extendedModelRegistry[m];
   expect(()=>validateExtendedModel(m,{...spec.defaults,script:'alert(1)'})).toThrow();
   for(const [key,f] of Object.entries(spec.fields)){
    if(f.type==='text'){expect(()=>updateExtendedModel(m,spec.defaults,key,'x'.repeat(f.maxLength+1))).toThrow();expect(finite(spec.derive(updateExtendedModel(m,spec.defaults,key,'')))).toBe(true);}
    else {const max=f.type==='select'?f.options.length-1:f.max,min=f.type==='select'?0:f.min;
     expect(()=>updateExtendedModel(m,spec.defaults,key,NaN)).toThrow();expect(()=>updateExtendedModel(m,spec.defaults,key,max+1)).toThrow();expect(()=>updateExtendedModel(m,spec.defaults,key,'bad')).toThrow();
     expect(finite(spec.derive(updateExtendedModel(m,spec.defaults,key,min)))).toBe(true);
     expect(finite(spec.derive(updateExtendedModel(m,spec.defaults,key,max)))).toBe(true);
    }
   }
  }
 });
 it('learns actual repeated adjacent character pairs without losing word text',()=>{
  const a=bpeHistory('low low lower low',6);expect(a.history.length).toBeGreaterThan(0);expect(a.history[0].count).toBe(4);expect(a.words.map(w=>w.join(''))).toEqual(['low','low','lower','low']);
  expect(bpeHistory('',15).history).toEqual([]);
 });
 it('reduces regression loss and recovers the signed trend on both datasets',()=>{
  for(const dataset of [0,1]){const a=regressionFit(dataset,.1,40);expect(a.losses.at(-1)!).toBeLessThan(a.losses[0]/10);expect(Math.sign(a.w)).toBe(dataset===0?1:-1);expect(a.losses.every((v,i)=>i===0||v<=a.losses[i-1]+1e-10)).toBe(true);}
  const s=updateModel('regression',{...defaults.regression,iterations:5},'rate',.2);expect(s.iterations).toBe(0);
 });
 it('quadratic gradient updates converge for stable rate and overshoot when too large',()=>{
  expect(gradientPath(3,.25,1)).toEqual([3,1.5]);expect(Math.abs(gradientPath(3,1.05,8).at(-1)!)).toBeGreaterThan(3);
 });
 it('computes confusion counts, precision, recall and F1',()=>{
  const a=classifierMetrics(.5);expect(a).toMatchObject({tp:4,fp:2,tn:3,fn:1,accuracy:.7,recall:.8});expect(a.precision).toBeCloseTo(2/3);expect(a.f1).toBeCloseTo(8/11);
  expect(classifierMetrics(1).precision).toBe(0);expect(classifierMetrics(0).recall).toBe(1);
 });
 it('reduces K-means inertia monotonically and assigns each point exactly once',()=>{
  for(const k of [2,3]){const a=kmeansRun(k,15);expect(a.centers).toHaveLength(k);expect(a.assignment).toHaveLength(11);expect(a.losses.every((v,i)=>i===0||v<=a.losses[i-1]+1e-9)).toBe(true);}
 });
 it('splits overlapping chunks, ranks relevant words and respects budgets',()=>{
  const a=chunkRetrieval('apple red fruit tree apple banana yellow fruit','banana',5,2,3,5);
  expect(a.chunks.map(c=>c.content)).toEqual(['apple red fruit tree apple','tree apple banana yellow fruit']);expect(a.ranked[0].id).toBe('C2');expect(a.selected.map(c=>c.id)).toEqual(['C2']);expect(a.used).toBe(5);
  expect(chunkRetrieval('one two three','unrelated',5,15,3,20).selected).toEqual([]);expect(chunkRetrieval('apple banana','apple',5,0,1,1).selected).toEqual([]);
 });
 it('blocks mock agent progress before approval and clears prior observation on task change',()=>{
  let s={...defaults['agent-workflow']};s=updateModel('agent-workflow',s,'step',4);expect(s.step).toBe(1);
  expect(extendedModelRegistry['agent-workflow'].derive(s)['agent-result']).toMatchObject({text:expect.stringContaining('No observation')});
  s=updateModel('agent-workflow',s,'approval',1);expect(s.step).toBe(1);s=updateModel('agent-workflow',s,'step',4);
  expect(extendedModelRegistry['agent-workflow'].derive(s)['agent-result']).toMatchObject({text:expect.stringContaining('Handbook')});
  s=updateModel('agent-workflow',s,'task',1);expect(s).toMatchObject({step:0,approval:0});
 });
 it('calculates school-subject values and handles dependent fraction inputs safely',()=>{
  const f=updateModel('fraction',defaults.fraction,'denominator',2);expect(f.numerator).toBe(2);expect(extendedModelRegistry.fraction.derive(f)['fraction-equivalence']).toMatchObject({numerator:4,denominator:4});
  expect(extendedModelRegistry['ohm-law'].derive({voltage:6,resistance:3})['circuit-diagram']).toMatchObject({current:2,metrics:[{label:'Current',value:'2 A'},{label:'Power',value:'12 W'}]});
  expect(extendedModelRegistry.pendulum.derive(defaults.pendulum)['pendulum-motion']).toMatchObject({period:expect.closeTo(2*Math.PI*Math.sqrt(1/9.81),5)});
 });
 it('normalizes only teacher-editable AI suggestions associated with planned visuals',()=>{
  const plan={title:'Fit a line',description:'Learn',chapters:[{title:'Train',description:'Fit',visuals:['regression-fit']}],models:{regression:{rate:.2}}};
  expect(validatePlan(plan).models?.regression).toEqual({dataset:0,rate:.2,iterations:0});
  expect(()=>validatePlan({...plan,models:{regression:{iterations:40}}})).toThrow();
  expect(()=>validatePlan({...plan,models:{'ohm-law':{voltage:10}}})).toThrow();
  expect(()=>validatePlan({...plan,models:{regression:{rate:10}}})).toThrow();
  expect(()=>validatePlan({...plan,models:{regression:{code:'run()'}}})).toThrow();
  expect(teacherFields('agent-workflow')).not.toHaveProperty('approval');
  expect(JSON.stringify([generationRegistry(),generationModelSettings()]).length).toBeLessThan(30_000);
 });
 it('keeps all curated templates schema 2 and covers every extended model',()=>{
  const models=new Set(flagshipAssets.flatMap(a=>Object.keys(a.definition.models)));for(const m of extendedModels)expect(models.has(m)).toBe(true);
  flagshipAssets.forEach(a=>expect(validateInteractiveDefinition(a.definition)).toEqual(a.definition));
 });
});
