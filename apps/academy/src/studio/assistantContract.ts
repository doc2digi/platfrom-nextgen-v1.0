import { parseAssessment, type Assessment } from '../../../../packages/runtimes/learning/src/writtenAssessmentModel';
import { maxNodeObjectives, maxObjectiveLength, validId, type Course } from '../../../../packages/domain/src/course/courseModel';

export const assistantActions = {
  outline: 'Course outline',
  details: 'Course details',
  objectives: 'Learning objectives',
  mapping: 'Objective mapping',
  'rewrite-objective': 'Rewrite an objective',
  page: 'Page structure and explanations',
  practice: 'Practice questions and hints',
  assessment: 'Written assessment with marks and revision',
  activity: 'Prediction and explanation activities',
} as const;
export const maxOutlineModules = 6;
export const defaultOutlineModules = 3;
// Leave one rules lookup for the course and cap distinct parent lookups for an outline save.
export const outlineTopicLimit = (modules: number) => Math.min(2, Math.floor((19 - modules) / (2 * modules)));

export type AssistantAction = keyof typeof assistantActions;
export type CourseDetails = Pick<Course, 'board' | 'grade' | 'subject' | 'language' | 'description'>;
export const courseDetailLimits = { board: 120, grade: 120, subject: 120, language: 120, description: 5000 } satisfies Record<keyof CourseDetails, number>;
export const courseDetailFields = Object.keys(courseDetailLimits) as (keyof CourseDetails)[];
export const isCourseAssistantAction = (action: AssistantAction) => action === 'outline' || action === 'objectives' || action === 'details' || action === 'rewrite-objective';
export type ObjectiveAddress = { nodeId?: string; index: number };
export type AssistantRequest = { courseId: string; revision: number; action: AssistantAction; pageId?: string; blockId?: string; moduleCount?: number; objective?: ObjectiveAddress; guidance: string };
type OutlineItem = { title: string; description: string; objectives: string[] };
type Outline = (OutlineItem & { topics: (OutlineItem & { sections: (OutlineItem & { pages: OutlineItem[] })[] })[] })[];
type Lesson = { kind: 'heading' | 'rich-text' | 'callout' | 'takeaway' | 'prediction' | 'practice' | 'explanation-response';
  title: string; body: string; question: string; options: string[]; answer: number; hint: string };
export type AssistantResult = { action: 'outline'; outline: Outline } | { action: 'objectives'; objectives: string[] } |
  { action: 'mapping'; objectiveIds: string[] } |
  { action: 'rewrite-objective'; objective: string } |
  { action: 'details'; details: CourseDetails } |
  { action: 'assessment'; title: string; instructions: string; assessment: Assessment } |
  { action: 'page' | 'practice' | 'activity'; blocks: Lesson[]; title?: string; description?: string };

export function parseAssistantRequest(value: Partial<AssistantRequest> | null): AssistantRequest | null {
  if (!value || typeof value.courseId !== 'string' || !validId(value.courseId) ||
    !Number.isSafeInteger(value.revision) || value.revision! < 1 ||
    typeof value.action !== 'string' || !Object.hasOwn(assistantActions, value.action) ||
    typeof value.guidance !== 'string' || value.guidance.length > 600) return null;
  const courseLevel = isCourseAssistantAction(value.action);
  if (courseLevel ? value.pageId !== undefined : typeof value.pageId !== 'string' || !validId(value.pageId)) return null;
  if (value.blockId !== undefined && (courseLevel || value.action === 'mapping' || typeof value.blockId !== 'string' || !validId(value.blockId))) return null;
  if (value.moduleCount !== undefined && (value.action !== 'outline' || !Number.isInteger(value.moduleCount) ||
    value.moduleCount < 1 || value.moduleCount > maxOutlineModules)) return null;
  const objective = value.objective;
  if (value.action === 'rewrite-objective') {
    if (!objective || !Number.isInteger(objective.index) || objective.index < 0 || objective.index >= (objective.nodeId ? maxNodeObjectives : 100) ||
      (objective.nodeId !== undefined && (typeof objective.nodeId !== 'string' || !validId(objective.nodeId)))) return null;
  } else if (objective !== undefined) return null;
  return { courseId: value.courseId, revision: value.revision!, action: value.action, pageId: value.pageId, blockId: value.blockId, moduleCount: value.moduleCount,
    ...(objective && { objective: { index: objective.index, nodeId: objective.nodeId } }), guidance: value.guidance.trim() };
}

export class AssistantValidationError extends Error {
  constructor(readonly field: string, readonly reason: string) {
    super(field + ': ' + reason);
    this.name = 'AssistantValidationError';
  }
}

function invalid(field: string, reason: string): never {
  throw new AssistantValidationError(field, reason);
}
function record(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid(field, 'Expected an object');
  return value as Record<string, unknown>;
}
function list<T>(value: unknown, field: string, max: number, map: (item: unknown, path: string) => T): T[] {
  if (!Array.isArray(value) || !value.length || value.length > max) invalid(field, `Expected 1–${max} items`);
  return value.map((item, index) => map(item, `${field}[${index}]`));
}
function text(value: unknown, field: string, max: number, optional = false): string {
  const cleaned = typeof value === 'string' ? value.trim() : '';
  if (optional && (value == null || typeof value === 'string' && !cleaned)) return '';
  if (!cleaned || cleaned.length > max) invalid(field, `Expected text of 1–${max} characters`);
  return cleaned;
}

export function parseAssistantResponse(action: AssistantAction, response: string | undefined, finishReason?: string, moduleCount?: number) {
  if (finishReason === 'MAX_TOKENS') invalid('response', 'Gemini reached its output limit');
  const source = response?.trim();
  if (!source) invalid('response', 'Gemini returned no text');
  let data: unknown;
  try { data = JSON.parse(source); }
  catch { invalid('response', 'Gemini returned invalid JSON'); }
  return parseAssistantResult(action, data, moduleCount);
}

export function parseAssistantResult(action: AssistantAction, raw: unknown, moduleCount?: number): AssistantResult {
  const data = record(raw, 'response');
  if (action === 'rewrite-objective') return { action, objective: text(data.objective, 'objective', maxObjectiveLength) };
  if (action === 'mapping') {
    if (Array.isArray(data.objectiveIds) && !data.objectiveIds.length) return { action, objectiveIds: [] };
    return { action, objectiveIds: list(data.objectiveIds, 'objectiveIds', 8, (value, field) => {
      const objectiveId = text(value, field, 128);
      return validId(objectiveId) ? objectiveId : invalid(field, 'Expected an objective ID');
    }) };
  }
  if (action === 'details') {
    const details = Object.fromEntries(courseDetailFields.map(field =>
      [field, text(data[field], field, courseDetailLimits[field], field === 'board')])) as CourseDetails;
    return { action, details };
  }
  if (action === 'objectives') return { action, objectives: list(data.objectives, 'objectives', 8, (title, path) => text(title, path, 300)) };
  if (action === 'outline') {
    const outlineItem = (item: Record<string, unknown>, path: string): OutlineItem => ({
      title: text(item.title, path + '.title', 180),
      description: text(item.description, path + '.description', 600),
      objectives: list(item.objectives, path + '.objectives', maxNodeObjectives, (value, field) => text(value, field, maxObjectiveLength)),
    });
    if (moduleCount !== undefined && (!Array.isArray(data.modules) || data.modules.length !== moduleCount))
      invalid('modules', 'Expected exactly ' + moduleCount + ' modules');
    return { action, outline: list(data.modules, 'modules', maxOutlineModules, (item, path) => {
    const module = record(item, path);
    return { ...outlineItem(module, path), topics: list(module.topics, path + '.topics', moduleCount ? outlineTopicLimit(moduleCount) : 2, (item, path) => {
      const topic = record(item, path);
      return { ...outlineItem(topic, path), sections: list(topic.sections, path + '.sections', 1, (item, path) => {
        const section = record(item, path);
        return { ...outlineItem(section, path), pages: list(section.pages, path + '.pages', 2, (item, path) => outlineItem(record(item, path), path)) };
      }) };
    }) };
  }) };
  }
  if (action === 'assessment') {
    try {
      return { action, title: text(data.title, 'title', 150), instructions: text(data.instructions, 'instructions', 700, true),
        assessment: parseAssessment(data.assessment) };
    } catch (error) {
      if (error instanceof AssistantValidationError) throw error;
      invalid('assessment', (error as Error).message);
    }
  }
  const allowed = { page: ['heading', 'rich-text', 'callout', 'takeaway'], practice: ['practice'],
    activity: ['prediction', 'explanation-response'] }[action];
  return { action, ...(action === 'page' && { title: text(data.title, 'title', 180, true), description: text(data.description, 'description', 1200, true) }), blocks: list(data.blocks, 'blocks', 6, (item, path) => {
    const block = record(item, path);
    if (typeof block.kind !== 'string' || !allowed.includes(block.kind)) invalid(path + '.kind', 'Unsupported block type for this action');
    const choice = block.kind === 'prediction' || block.kind === 'practice';
    const options = choice ? list(block.options, path + '.options', 5, (option, optionPath) => {
      const label = text(option, optionPath, 300);
      if (/\r|\n/.test(label)) invalid(optionPath, 'Expected a single line');
      return label;
    }) : [];
    const answer = choice && typeof block.answer === 'number' ? block.answer : 0;
    if (choice && options.length < 2) invalid(path + '.options', 'Expected at least two options');
    if (choice && (!Number.isInteger(answer) || answer < 1 || answer > options.length))
      invalid(path + '.answer', 'Expected a one-based index pointing to an existing option');
    return { kind: block.kind as Lesson['kind'], title: text(block.title, path + '.title', 150),
      body: text(block.body, path + '.body', 3000, choice || block.kind === 'heading'),
      question: choice ? text(block.question, path + '.question', 500) : '',
      options, answer, hint: text(block.hint, path + '.hint', 500, true) };
  }) };
}
