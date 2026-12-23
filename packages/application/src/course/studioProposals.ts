import { maxObjectiveLength, type Course } from '../../../domain/src/course/courseModel';
import type { CourseDetails, ObjectiveAddress } from '../../../../apps/academy/src/studio/assistantContract';

export type StudioProposal = {
  id: string;
  courseId: string;
  baseRevision: number;
  summary: string;
  pageDetails?: { pageId: string; title: string; description: string };
  courseDetails?: Partial<CourseDetails>;
  objectiveMapping?: { pageId: string; objectiveIds: string[] };
  replaceAssessmentId?: string;
  objectiveRewrite?: ObjectiveAddress & { text: string };
  changes: Partial<Pick<Course, 'objectives' | 'nodes'>>;
};

export function acceptProposal(course: Course, proposal: StudioProposal): Course {
  if (course.status !== 'draft' || course.archived || course.id !== proposal.courseId || course.revision !== proposal.baseRevision)
    throw new Error('The proposal does not match the editable draft');
  if (proposal.objectiveRewrite) {
    const { nodeId, index, text } = proposal.objectiveRewrite;
    const title = text.trim();
    if (!title || title.length > maxObjectiveLength) throw new Error('Enter a valid objective.');
    const node = course.nodes.find(item => item.id === nodeId);
    const current = nodeId ? node?.learningObjectives?.[index] : course.objectives[index]?.title;
    if (!current?.trim()) throw new Error('The objective could not be found.');
    const now = Date.now();
    return node ? { ...course, nodes: course.nodes.map(item => item === node ? {
      ...node, updatedAt: now, learningObjectives: node.learningObjectives!.map((value, i) => i === index ? title : value),
    } : item) } : { ...course, objectives: course.objectives.map((item, i) => i === index ? { ...item, title, updatedAt: now } : item) };
  }
  const objectives = [...course.objectives];
  const objectiveKey = (title: string) => title.trim().replace(/\s+/g, ' ').toLowerCase();
  const objectiveTitles = new Set(course.objectives.map(item => objectiveKey(item.title)));
  for (const objective of proposal.changes.objectives ?? []) {
    const key = objectiveKey(objective.title);
    if (!key || objectiveTitles.has(key)) continue;
    objectiveTitles.add(key);
    objectives.push({ ...objective, title: objective.title.trim() });
  }
  const suggestions = new Map(proposal.changes.nodes?.map(node => [node.id, node]));
  const validObjectives = new Set(objectives.filter(item => item.title.trim()).map(item => item.id));
  const nodes = course.nodes.map(node => {
    const suggestion = suggestions.get(node.id);
    if (node.kind !== 'page') return node;
    const mapping = proposal.objectiveMapping?.pageId === node.id ? proposal.objectiveMapping : undefined;
    if (!suggestion && !mapping) return node;
    suggestions.delete(node.id);
    const details = proposal.pageDetails?.pageId === node.id ? proposal.pageDetails : undefined;
    const replacement = proposal.replaceAssessmentId && suggestion?.blocks.find(block => block.id === proposal.replaceAssessmentId && block.kind === 'assessment');
    return { ...node, ...(details && { title: details.title, description: details.description }),
      objectiveIds: mapping ? [...new Set([...node.objectiveIds, ...mapping.objectiveIds.filter(id => validObjectives.has(id))])] : node.objectiveIds,
      blocks: replacement ? node.blocks.map(block => block.id === replacement.id && block.kind === 'assessment'
        ? { ...block, fields: replacement.fields, updatedAt: Date.now() } : block)
        : suggestion && !proposal.replaceAssessmentId ? [...node.blocks, ...suggestion.blocks] : node.blocks, updatedAt: Date.now() };
  });
  nodes.push(...suggestions.values());
  if (objectives.length > 100 || nodes.length > 200 || nodes.some(node => node.blocks.length > 100))
    throw new Error('Adding these suggestions would exceed the course capacity.');
  const details = Object.fromEntries(Object.entries(proposal.courseDetails ?? {}).filter(([field, value]) =>
    value.trim() && !course[field as keyof CourseDetails].trim()));
  return { ...course, ...details, objectives, nodes };
}
