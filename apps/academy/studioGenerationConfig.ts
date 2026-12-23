import { ThinkingLevel, type GenerateContentConfig } from '@google/genai';
import { courseDetailFields, outlineTopicLimit, defaultOutlineModules, type AssistantAction } from './src/studio/assistantContract';
import { maxNodeObjectives } from '../../packages/domain/src/course/courseModel';

const string = { type: 'string' };
const object = (properties: Record<string, unknown>) => ({ type: 'object', properties, required: Object.keys(properties) });
const array = (items: unknown, minItems: number, maxItems: number) => ({ type: 'array', items, minItems, maxItems });
const title = { title: string };
const outlineItem = { ...title, description: string, objectives: array(string, 1, maxNodeObjectives) };
const outline = (count: number) => object({ modules: array(object({ ...outlineItem, topics: array(object({
  ...outlineItem, sections: array(object({ ...outlineItem, pages: array(object(outlineItem), 1, 2) }), 1, 1),
}), 1, outlineTopicLimit(count)) }), count, count) });
const kind = (...values: string[]) => ({ type: 'string', enum: values });
const choice = (name: string) => object({ kind: kind(name), ...title, body: string,
  question: string, options: array(string, 2, 5), answer: { type: 'integer' }, hint: string });
const integer = { type: 'integer' };
const repeated = (items: unknown) => ({ type: 'array', items });
const assessmentQuestion = object({ id: string, prompt: string, marks: integer, modelAnswer: string,
  acceptableAnswers: repeated(string), hint: string, revisionPrompt: string,
  rubric: repeated(object({ description: string, points: integer })),
});
const schemas: Record<Exclude<AssistantAction, 'outline'>, object> = {
  'rewrite-objective': object({ objective: string }),
  details: object(Object.fromEntries(courseDetailFields.map(field => [field, string]))),
  objectives: object({ objectives: array(string, 1, 8) }),
  mapping: object({ objectiveIds: array(string, 0, 8) }),
  page: object({ title: string, description: string, blocks: array(object({ kind: kind('heading', 'rich-text', 'callout', 'takeaway'), ...title, body: string }), 1, 6) }),
  assessment: object({ title: string, instructions: string, assessment: object({ totalMarks: integer,
    sections: repeated(object({ title: string, questions: repeated(assessmentQuestion) })),
  }) }),
  practice: object({ blocks: array(choice('practice'), 1, 6) }),
  activity: object({ blocks: array({ anyOf: [
    choice('prediction'), object({ kind: kind('explanation-response'), ...title, body: string }),
  ] }, 1, 6) }),
};

export function studioGenerationConfig(action: AssistantAction, model: string, moduleCount = defaultOutlineModules): GenerateContentConfig {
  return {
    responseMimeType: 'application/json',
    responseJsonSchema: action === 'outline' ? outline(moduleCount) : schemas[action],
    maxOutputTokens: action === 'assessment' || action === 'outline' ? 8000 : 4800,
    ...(model.startsWith('gemini-3') && { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }),
  };
}
