import { expect,test,vi } from 'vitest';
vi.mock('../firebaseRuntime',()=>({adminFirestore:{}}));
import { planAssessment,finalizeAssessment,assessmentTypeCounts } from '../aiAssessmentGeneration';

test('selected assessment types determine all requested question slots', () => {
  const sections = [{ objectives: [{ id: 'objective', objective: 'Explain the lesson concept' }] }];
  const questions = planAssessment(sections, 7, {}, ['multiple-choice', 'true-false']).flat();
  expect(questions).toHaveLength(7);
  expect(questions.filter(question => question.type === 'multiple-choice')).toHaveLength(4);
  expect(questions.filter(question => question.type === 'true-false')).toHaveLength(3);
  expect(questions.some(question => question.type === 'fill-blank')).toBe(false);
  expect(assessmentTypeCounts(5, ['fill-blank'])).toMatchObject({ 'multiple-choice': 0, 'true-false': 0, 'fill-blank': 5 });
});

test('small assessment plans include the end of long lessons and enforce the requested type counts',()=>{
  const sections = Array.from({length:100},(_,i)=>({objectives:[{id:`objective-${i}`,objective:`Concept ${i}`}]}));
  const plan = planAssessment(sections,8);
  expect(plan[0]).toHaveLength(1);expect(plan[99]).toHaveLength(1);
  expect(plan.flat()).toHaveLength(8);
  expect(plan.flat().filter(q=>q.type==='multiple-choice')).toHaveLength(4);
  expect(plan.flat().filter(q=>q.type==='true-false')).toHaveLength(2);
  expect(plan.flat().filter(q=>q.type==='fill-blank')).toHaveLength(2);
  expect(assessmentTypeCounts(3)).toEqual({'multiple-choice':2,'true-false':0,'fill-blank':1});
});
test('assessment validation has no timeline spacing rule and rejects duplicate Unicode questions and invalid answer keys',()=>{
  const candidates:any[] = [{id:'a',type:'multiple-choice',question:'Question one',explanation:'Grounded explanation',options:[{id:'a',text:'One',isCorrect:true},{id:'b',text:'Two',isCorrect:false},{id:'c',text:'Three',isCorrect:false}]},{id:'b',type:'multiple-choice',question:'Question two',explanation:'Grounded explanation',options:[{id:'a',text:'One',isCorrect:true},{id:'b',text:'Two',isCorrect:false},{id:'c',text:'Three',isCorrect:false}]},{id:'c',type:'fill-blank',question:'??? ????? ___ ??',correctAnswers:['?????'],explanation:'Grounded explanation'}];
  expect(finalizeAssessment(candidates,[],3).map(q=>q.id)).toEqual(['a','b','c']);
  expect(()=>finalizeAssessment(candidates,['??? ????? ___ ??'],3)).toThrow('repeats');
  candidates[0].options[1].isCorrect=true;
  expect(()=>finalizeAssessment(candidates,[],3)).toThrow('answer key');
});

test('assessment planning favors distinct objectives over repeated section summaries',()=>{
  const sections=Array.from({length:3},(_,i)=>({objectives:[{id:`repeat-${i}`,objective:'Repeated summary'},{id:`distinct-${i}`,objective:`Distinct concept ${i}`}]}));
  const plan=planAssessment(sections,3).flat();
  expect(new Set(plan.map(slot=>slot.objective)).size).toBe(3);
  expect(new Set(plan.map(slot=>slot.purpose)).size).toBe(3);
});
