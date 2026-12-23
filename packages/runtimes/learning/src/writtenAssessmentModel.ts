import {parseDefinition} from '../../../../apps/academy/src/interactive/engine';
﻿import { validId, type CourseNode } from '../../../domain/src/course/courseModel';

export type Criterion = { id: string; description: string; points: number };
export type WrittenQuestion = {
  id: string; prompt: string; marks: number; modelAnswer: string; acceptableAnswers: string[];
  rubric: Criterion[]; hint: string; revisionPrompt: string;
};
export type Assessment = { totalMarks: number; sections: { title: string; questions: WrittenQuestion[] }[] };
export type PublicQuestion = Pick<WrittenQuestion, 'id' | 'prompt' | 'marks'>;
export type PublicAssessment = { totalMarks: number; sections: { title: string; questions: PublicQuestion[] }[] };
export type QuestionFeedback = { id: string; earned: number; marks: number; feedback: string; modelAnswer: string };
export type AssessmentResult = { earned: number; total: number; questions: QuestionFeedback[] };
export type RevisionStep = PublicQuestion & { index: number; count: number; hintUsed: boolean; hint?: string; hintAvailable: boolean };
export type AssessmentState = { result?: AssessmentResult; revision?: RevisionStep; previous?: QuestionFeedback; complete?: boolean };

function record(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(field + ' must be an object.');
  return value as Record<string, unknown>;
}
function text(value: unknown, field: string, max: number, optional = false) {
  if (optional && value == null) return '';
  if (typeof value !== 'string' || value.length > max || (!optional && !value.trim()))
    throw new Error(field + ' needs text of up to ' + max + ' characters.');
  return value.trim();
}
function points(value: unknown, field: string, max: number) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > max)
    throw new Error(field + ' must be a whole number from 1 to ' + max + '.');
  return value;
}
function list<T>(value: unknown, field: string, limit: number, map: (item: unknown, index: number) => T): T[] {
  if (!Array.isArray(value) || !value.length || value.length > limit) throw new Error(field + ' needs 1 to ' + limit + ' entries.');
  return value.map(map);
}
export const questionsOf = (assessment: Assessment) => assessment.sections.flatMap(section => section.questions);
export function parseAssessment(value: unknown): Assessment {
  const source = record(value, 'Assessment');
  const totalMarks = points(source.totalMarks, 'Total marks', 100);
  const ids = new Set<string>();
  const sections = list(source.sections, 'Assessment sections', 5, (item, sectionIndex) => {
    const section = record(item, 'Section');
    const questions = list(section.questions, 'Questions in section ' + (sectionIndex + 1), 15, (item, index) => {
      const question = record(item, 'Question');
      const name = 'Question ' + (index + 1) + ' in section ' + (sectionIndex + 1);
      const id = text(question.id, name + ' ID', 100);
      if (!validId(id) || ids.has(id) || ['__proto__', 'constructor', 'prototype'].includes(id))
        throw new Error(name + ' needs a unique ID.');
      ids.add(id);
      const marks = points(question.marks, name + ' marks', 20);
      const rubric = list(question.rubric, name + ' rubric', 12, (item, criterion) => {
        const rule = record(item, 'Rubric criterion');
        return { id: 'criterion-' + (criterion + 1), description: text(rule.description, name + ' rubric criterion', 500),
          points: points(rule.points, 'Criterion points', marks) };
      });
      if (rubric.reduce((sum, item) => sum + item.points, 0) !== marks) throw new Error(name + ' rubric points must add up to its marks.');
      return {
        id, marks, rubric, prompt: text(question.prompt, name + ' prompt', 700),
        modelAnswer: text(question.modelAnswer, name + ' model answer', 1200),
        acceptableAnswers: question.acceptableAnswers == null || Array.isArray(question.acceptableAnswers) && !question.acceptableAnswers.length
          ? [] : list(question.acceptableAnswers, name + ' acceptable answers', 5, answer => text(answer, 'Acceptable answer', 400, true)).filter(Boolean),
        hint: text(question.hint, 'Hint', 400, true), revisionPrompt: text(question.revisionPrompt, 'Revision prompt', 700, true),
      };
    });
    return { title: text(section.title, 'Section title', 150), questions };
  });
  const questions = sections.flatMap(section => section.questions);
  if (questions.length > 15) throw new Error('An assessment supports up to 15 questions.');
  if (questions.reduce((sum, item) => sum + item.marks, 0) !== totalMarks) throw new Error('Question marks must add up to the declared total.');
  const assessment = { totalMarks, sections };
  if (new TextEncoder().encode(JSON.stringify(assessment)).length > 40_000) throw new Error('Shorten the rubric or model answers to fit the scoring limit.');
  return assessment;
}
export function assessmentFromFields(fields: Record<string, string>) {
  return parseAssessment(JSON.parse(fields.assessment || '{}'));
}
export function publicAssessment(assessment: Assessment): PublicAssessment {
  return { totalMarks: assessment.totalMarks, sections: assessment.sections.map(section => ({
    title: section.title,
    questions: section.questions.map(({ id, prompt, marks }) => ({ id, prompt, marks })),
  })) };
}
export function redactAssessmentAnswers(page: CourseNode): CourseNode {
  return { ...page, blocks: (page.blocks ?? []).map(block => {
    if(block.kind==='interactive'){if(/^[a-f0-9-]{36}$/.test(block.fields.libraryId||''))return {...block,fields:{title:block.fields.title||'Interactive lab',libraryId:block.fields.libraryId,body:block.fields.body||''}};try{const d=parseDefinition(block.fields.definition);if(d.task?.graded){d.task={...d.task,condition:false,hidden:true};return {...block,fields:{title:block.fields.title,definition:JSON.stringify(d)}}}}catch{return {...block,fields:{title:block.fields.title||'Interactive lab'}}}return block;}
    if (block.kind !== 'assessment') return block;
    let assessmentPublic = '';
    try { assessmentPublic = JSON.stringify(publicAssessment(assessmentFromFields(block.fields))); }
    catch { /* An incomplete assessment stays unavailable to learners. */ }
    return { ...block, fields: { title: block.fields.title || 'Assessment', body: block.fields.body || '', assessmentPublic } };
  }) };
}
export function assessmentErrors(fields: Record<string, string>) {
  try { assessmentFromFields(fields); return []; }
  catch (error) { return [error instanceof SyntaxError ? 'Assessment JSON is invalid.' : (error as Error).message]; }
}
export function starterAssessment(): Assessment {
  return { totalMarks: 1, sections: [{ title: 'Short answers', questions: [{
    id: 'question-1', prompt: '', marks: 1, modelAnswer: '', acceptableAnswers: [],
    rubric: [{ id: 'criterion-1', description: '', points: 1 }], hint: '', revisionPrompt: '',
  }] }] };
}

export function twentyMarkTemplate(): Assessment {
  return { totalMarks: 20, sections: [
    { title: 'Section A ? Very short answers', count: 5, marks: 1 },
    { title: 'Section B ? Short answers', count: 5, marks: 2 },
    { title: 'Section C ? Extended response', count: 1, marks: 5 },
  ].map((section, group) => ({
    title: section.title,
    questions: Array.from({ length: section.count }, (_, index) => ({
      ...starterAssessment().sections[0].questions[0],
      id: 'question-' + (group * 5 + index + 1),
      marks: section.marks,
      rubric: [{ id: 'criterion-1', description: '', points: section.marks }],
    })),
  })) };
}
