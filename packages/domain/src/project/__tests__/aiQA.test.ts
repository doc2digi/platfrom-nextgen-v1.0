import { expect, test } from 'vitest';
import { DEFAULT_AI_QA_SETTINGS, resolveAIQASettings } from '../aiQA';

test('older lessons retain a working tutor with default preferences',()=>{
  expect(resolveAIQASettings()).toEqual(DEFAULT_AI_QA_SETTINGS);
});

test('saved settings normalize unsupported values and bound user-facing content',()=>{
  const settings=resolveAIQASettings({assistantName:'x'.repeat(100),teachingStyle:'arbitrary',answerLength:'unlimited',language:'invented',suggestedQuestions:[' First ','First',null,...Array.from({length:10},(_,i)=>`Question ${i}`)]} as any);
  expect(settings.assistantName).toHaveLength(60);
  expect(settings.teachingStyle).toBe('direct');
  expect(settings.answerLength).toBe('standard');
  expect(settings.language).toBe('auto');
  expect(settings.suggestedQuestions).toHaveLength(6);
  expect(settings.suggestedQuestions[0]).toBe('First');
});
