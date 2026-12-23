import { expect, test } from 'vitest';
import { normalizeGeneratedInteractions } from '../aiInteractionHelpers';

const normalize = (item: Record<string, unknown>) => normalizeGeneratedInteractions([item], { pauseVideo: true, durationSeconds: 120 });

test.each(['matching','categorization'])('%s drafts need valid target keys',type=>{
  const item={type,prompt:'Match the terms',items:[{id:'a',text:'Input',targetId:'x'},{id:'b',text:'Output',targetId:'y'}],targets:[{id:'x',text:'Enters'},{id:'y',text:'Leaves'}]};
  expect(normalize(item)[0]).toMatchObject({type,pauseVideo:true,contributesToScore:true,points:1,items:item.items});
  expect(normalize({...item,targets:[]})).toEqual([]);
  expect(normalize({...item,items:[{...item.items[0],targetId:'missing'},item.items[1]]})).toEqual([]);
});

test('ordering drafts preserve the authored answer sequence and reject duplicate steps',()=>{
  const item={type:'ordering',prompt:'Arrange the steps',items:[{id:'a',text:'Prepare'},{id:'b',text:'Execute'}]};
  expect(normalize(item)[0]).toMatchObject({type:'ordering',items:item.items,targets:[]});
  expect(normalize({...item,items:[item.items[0],item.items[0]]})).toEqual([]);
});

test.each(['Learn [concept].', 'Learn [_____].'])('fill-blank normalizes %s without revealing answers', templateText => {
  expect(normalize({ type: 'fill-blank', templateText, correctAnswers: ['concept', 'idea'] })[0]).toMatchObject({ templateText: 'Learn [_____].', correctAnswers: ['concept', 'idea'] });
});

test.each([
  { templateText: 'Learn [_____].', correctAnswers: [] },
  { templateText: 'Learn [_____].', correctAnswers: ['_____'] },
  { templateText: 'Learn [wrong].', correctAnswers: ['concept'] },
  { templateText: 'Learn [_____] and [_____].', correctAnswers: ['concept'] },
])('rejects unusable fill-blank drafts: %j', item => {
  expect(normalize({ type: 'fill-blank', ...item })).toEqual([]);
});

test('true-false requires an actual boolean answer', () => {
  expect(normalize({ type: 'true-false', question: 'A claim', isTrue: 'false' })).toEqual([]);
  expect(normalize({ type: 'true-false', question: 'A claim', isTrue: false })[0]).toMatchObject({ isTrue: false });
});

test.each(['multiple-choice', 'confidence-answer'])('%s rejects duplicate answer options', type => {
  expect(normalize({ type, question: 'Choose one', options: [{ text: 'Same', isCorrect: true }, { text: ' same ', isCorrect: false }, { text: 'Other', isCorrect: false }] })).toEqual([]);
});
