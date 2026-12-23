import type { AssistantRequest } from './src/studio/assistantContract';
import type { Block, Course, CourseNode } from '../../packages/domain/src/course/courseModel';
import type { Assessment } from '../../packages/runtimes/learning/src/writtenAssessmentModel';

type OutlineItem = Pick<CourseNode, 'id' | 'parentId' | 'kind' | 'title' | 'description' | 'position' | 'learningObjectives'>;
type Settings = Pick<Course, 'title' | 'board' | 'grade' | 'subject' | 'language' | 'description' | 'objectives'>;
const clip = (value: unknown, max: number) => typeof value === 'string' ? value.trim().slice(0, max) : '';

function assessmentContext(block: Block) {
  try {
    const assessment: Partial<Assessment> | null = JSON.parse(block.fields.assessment || 'null');
    if (!assessment || !Array.isArray(assessment.sections)) return undefined;
    return {
      totalMarks: Number.isInteger(assessment.totalMarks) ? assessment.totalMarks : undefined,
      sections: assessment.sections.slice(0, 5).map(section => ({
        title: clip(section?.title, 150),
        questions: Array.isArray(section?.questions) ? section.questions.slice(0, 15).map(question => ({
          prompt: clip(question?.prompt, 700), marks: Number.isInteger(question?.marks) ? question.marks : undefined,
          modelAnswer: clip(question?.modelAnswer, 600),
          rubric: Array.isArray(question?.rubric) ? question.rubric.slice(0, 12).map(criterion => ({
            description: clip(criterion?.description, 200), points: Number.isInteger(criterion?.points) ? criterion.points : undefined,
          })) : [],
        })) : [],
      })),
    };
  } catch { return undefined; }
}

export function buildStudioContext(input: AssistantRequest, course: Settings, outline: OutlineItem[], page?: CourseNode, block?: Block) {
  const objectives = (course.objectives ?? []).slice(0, 100);
  const selectedObjectives = new Set([...(page?.objectiveIds ?? []), ...(block?.objectiveIds ?? [])]);
  const ancestors: OutlineItem[] = [];
  let parent = page?.parentId;
  while (parent && ancestors.length < 3) {
    const node = outline.find(item => item.id === parent);
    if (!node) break;
    ancestors.unshift(node);
    parent = node.parentId;
  }
  const summarize = (node: OutlineItem) => ({ kind: node.kind, title: clip(node.title, 200) });
  const summarizeBlock = (item: Block) => ({
    kind: item.kind, title: clip(item.fields?.title, 150), content: clip(item.fields?.body, 700),
    question: clip(item.fields?.question, 350),
  });
  return {
    courseSettings: {
      title: clip(course.title, 180), curriculum: clip(course.board, 120), grade: clip(course.grade, 120),
      subject: clip(course.subject, 120), language: clip(course.language, 120), description: clip(course.description, 1200),
    },
    learningObjectives: (input.action === 'objectives' ? objectives : objectives.slice(0, 12)).map(item => clip(item.title, 300)),
    ...(input.action === 'mapping' && { availableObjectives: objectives
      .filter(item => item.title.trim() && !selectedObjectives.has(item.id))
      .map(item => ({ id: item.id, title: clip(item.title, 300) })) }),
    existingOutline: (() => {
      const result: { depth: number; kind: string; title: string }[] = [];
      function walk(parentId: string, depth: number) {
        if (depth > 3 || result.length >= 32) return;
        const siblings = outline.filter(item => item.parentId === parentId).sort((a, b) => a.position - b.position);
        for (const node of siblings) {
          if (result.length >= 32) break;
          result.push({ depth, ...summarize(node) });
          walk(node.id, depth + 1);
        }
      }
      walk(input.courseId, 0);
      return result;
    })(),
    page: page && {
      title: clip(page.title, 240), description: clip(page.description, 1200),
      learningObjectives: page.learningObjectives?.slice(0, 5).map(item => clip(item, 300)),
      within: ancestors.map(node => ({ ...summarize(node),
        learningObjectives: node.learningObjectives?.slice(0, 5).map(item => clip(item, 300)) })),
      mappedObjectives: objectives.filter(item => selectedObjectives.has(item.id)).slice(0, 12).map(item => clip(item.title, 300)),
      existingBlocks: (page.blocks ?? []).slice(0, 8).map(summarizeBlock),
    },
    targetBlock: block && { ...summarizeBlock(block),
      ...(input.action === 'assessment' && block.kind === 'assessment' && { assessment: assessmentContext(block) }) },
    educatorGuidance: input.guidance,
  };
}
