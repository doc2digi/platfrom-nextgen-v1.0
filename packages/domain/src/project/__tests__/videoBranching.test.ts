import { expect, test } from 'vitest';
import type { AnyInteraction } from '../types';
import { assignedInteractionIds, resolveVideoBranch, validateVideoBranches } from '../videoBranching';

const source: AnyInteraction = {id:'source',type:'multiple-choice',title:'Concept check',timestamp:30,pauseVideo:true,x:50,y:50,question:'Choose',options:[{id:'a',text:'Correct',isCorrect:true},{id:'b',text:'Misconception',isCorrect:false},{id:'c',text:'Another mistake',isCorrect:false}],videoBranching:{enabled:true,routes:[{id:'wrong',condition:'incorrect',action:'review',startTime:10,endTime:20,returnTime:31,retryInteractionId:'retry'},{id:'specific',condition:'option',optionId:'c',action:'review',startTime:2,endTime:8,returnTime:31,retryInteractionId:'other-retry'}]}};
const retry = (id:string): AnyInteraction => ({id,type:'true-false',title:id,timestamp:60,pauseVideo:true,x:50,y:50,question:'Fresh question',isTrue:true});
const interactions = () => [structuredClone(source),retry('retry'),retry('other-retry')];

test('answer-specific paths override incorrect paths and ignore forged correctness', () => {
  expect(resolveVideoBranch(source,{correct:true,response:{selectedOptionId:'b'}})?.id).toBe('wrong');
  expect(resolveVideoBranch(source,{correct:true,response:{selectedOptionId:'c'}})?.id).toBe('specific');
  expect(resolveVideoBranch(source,{correct:false,response:{selectedOptionId:'a'}})).toBeUndefined();
  expect(resolveVideoBranch(source,{correct:false,response:{selectedOptionId:'unknown'}})).toBeUndefined();
  expect(resolveVideoBranch(source,{correct:false})).toBeUndefined();
});

test('only the retry on the selected path is assigned', () => {
  expect([...assignedInteractionIds(interactions(),{})]).toEqual(['source']);
  expect([...assignedInteractionIds(interactions(),{source:{completed:true,response:{selectedOptionId:'b'}}})]).toEqual(['source','retry']);
  expect([...assignedInteractionIds(interactions(),{source:{completed:true,response:{selectedOptionId:'c'}}})]).toEqual(['source','other-retry']);
  expect([...assignedInteractionIds(interactions(),{source:{completed:true,response:{selectedOptionId:'a'}}})]).toEqual(['source']);
});

test('a bounded review with a fresh retry and a return is valid', () => {
  expect(validateVideoBranches(interactions(),120)).toEqual([]);
});

test('validation rejects broken destinations, missing questions, and cycles', () => {
  const items = interactions();
  const route = items[0].videoBranching!.routes[0];
  route.endTime = route.startTime;
  route.returnTime = 30;
  route.retryInteractionId = 'missing';
  const errors = validateVideoBranches(items,120).map(issue=>issue.message).join(' ');
  expect(errors).toMatch(/Review end/);
  expect(errors).toMatch(/Return after/);
  expect(errors).toMatch(/different, active question/);
  route.endTime = 20; route.returnTime = 31; route.retryInteractionId = 'source';
  expect(validateVideoBranches(items,120).some(issue=>issue.message.includes('different, active question'))).toBe(true);
});

test('required main checkpoints cannot be skipped, optional ones can', () => {
  const items = interactions();
  items[0].videoBranching!.routes = [{id:'skip',condition:'correct',action:'jump',startTime:90}];
  expect(validateVideoBranches(items,120).some(issue=>issue.message.includes('skips required'))).toBe(true);
  items[1].required = false; items[2].required = false;
  expect(validateVideoBranches(items,120)).toEqual([]);
  items[0].videoBranching!.routes[0].startTime=10;
  expect(validateVideoBranches(items,120).some(issue=>issue.message.includes('move forward'))).toBe(true);
});

test('nested branches on retry questions are rejected', () => {
  const items = interactions();
  items[1].videoBranching={enabled:true,routes:[{id:'cycle',condition:'incorrect',action:'review',startTime:1,endTime:5,returnTime:61,retryInteractionId:'source'}]};
  expect(validateVideoBranches(items,120).some(issue=>issue.message.includes('cannot start another'))).toBe(true);
});

test('True/False and fill-blank routes resolve actual answers', () => {
  const tf = {...retry('tf'),videoBranching:{enabled:true,routes:[{id:'wrong',condition:'incorrect' as const,action:'continue' as const}]}};
  expect(resolveVideoBranch(tf,{correct:true,response:{booleanAnswer:false}})?.id).toBe('wrong');
  const blank:AnyInteraction = {...retry('blank'),type:'fill-blank',correctAnswers:['HTML','HyperText Markup Language'],videoBranching:{enabled:true,routes:[{id:'right',condition:'correct',action:'continue'}]}};
  expect(resolveVideoBranch(blank,{correct:false,response:{textAnswer:' html '}})?.id).toBe('right');
});
