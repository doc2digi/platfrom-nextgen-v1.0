import { expect, test } from 'vitest';
import { checkpointRevision } from './checkpointRevision';

test('structured revision exposes the saved answer and key only after completion',()=>{
  const checkpoint={type:'matching',prompt:'Match terms',items:[{id:'a',text:'Input',targetId:'x'},{id:'b',text:'Output',targetId:'y'}],targets:[{id:'x',text:'Enters'},{id:'y',text:'Leaves'}]};
  const response={assignments:{a:'y',b:'x'}};
  expect(checkpointRevision(checkpoint,false,response)).not.toHaveProperty('correctAnswer');
  expect(checkpointRevision(checkpoint,true,response)).toMatchObject({correctAnswer:'Input: Enters; Output: Leaves',learnerAnswer:'Input: Leaves; Output: Enters'});
  expect(checkpointRevision({...checkpoint,type:'ordering'},true,{orderedItemIds:['b','a']})).toMatchObject({correctAnswer:'1. Input; 2. Output',learnerAnswer:'1. Output; 2. Input'});
});
const question = { id: 'q', title: 'Ocean check', type: 'multiple-choice', question: 'Which ocean is largest?', options: [{ id: 'a', text: 'Pacific', isCorrect: true }, { id: 'b', text: 'Atlantic', isCorrect: false }], explanation: 'The Pacific covers the largest area.', evaluationHint: 'private instructor guidance' };
test('completed questions include answer text, the submitted choice and explanation', () => {
  const revision = checkpointRevision(question, true, { selectedOptionIds: ['b'], privateData: 'secret' });
  expect(revision).toMatchObject({ question: question.question, correctAnswer: 'Pacific', learnerAnswer: 'Atlantic', explanation: question.explanation });
  expect(revision.options).toEqual([{ text: 'Pacific', correct: true, selected: false }, { text: 'Atlantic', correct: false, selected: true }]);
  expect(JSON.stringify(revision)).not.toMatch(/private|secret/);
});
test('uncompleted questions do not disclose correct flags, answers or explanations', () => {
  const revision = checkpointRevision(question, false, { selectedOptionId: 'a' });
  expect(revision).not.toHaveProperty('correctAnswer'); expect(revision).not.toHaveProperty('explanation'); expect(revision).not.toHaveProperty('learnerAnswer');
  expect(revision.options).toEqual([{ text: 'Pacific' }, { text: 'Atlantic' }]);
});
test('true/false preserves a false answer and fill blanks preserve all accepted answers', () => {
  expect(checkpointRevision({ type: 'true-false', statement: 'The earth is flat.', isTrue: false }, true, { booleanAnswer: false })).toMatchObject({ correctAnswer: 'False', learnerAnswer: 'False' });
  expect(checkpointRevision({ type: 'fill-blank', prompt: 'Name the ocean.', correctAnswers: ['Pacific', 'Pacific Ocean'] }, true, { textAnswer: 'Atlantic' })).toMatchObject({ correctAnswer: 'Pacific / Pacific Ocean', learnerAnswer: 'Atlantic' });
});
test('predictions respect disabled or future reveals', () => {
  const prediction = { type: 'prediction-pause', prompt: 'What happens next?', revealMode: 'at-reveal-timestamp', revealTimestamp: 90, revealMessage: 'A reveal', options: [{ id: 'a', text: 'It falls.', isExpectedOutcome: true }] };
  expect(checkpointRevision(prediction, true, null, 30)).not.toHaveProperty('correctAnswer');
  expect(checkpointRevision(prediction, true, null, 100).correctAnswer).toBe('It falls.');
  expect(checkpointRevision({ ...prediction, revealMode: 'never' }, true, null, 100)).not.toHaveProperty('explanation');
  expect(checkpointRevision({ ...prediction, revealMode: undefined }, true, null, 30)).not.toHaveProperty('correctAnswer');
  expect(checkpointRevision({ ...prediction, revealMode: undefined, revealTimestamp: undefined }, true, null, 100)).not.toHaveProperty('correctAnswer');
});
test('open-ended practice does not fabricate a correct answer or expose author hints', () => {
  const revision = checkpointRevision({ type: 'concept-check', question: 'Explain tides.', evaluationHint: 'private rubric' }, true, { textAnswer: 'The moon influences tides.' });
  expect(revision.learnerAnswer).toBe('The moon influences tides.');
  expect(revision.answerNote).toBe('This checkpoint has no single fixed correct answer.');
  expect(JSON.stringify(revision)).not.toContain('private rubric');
});
