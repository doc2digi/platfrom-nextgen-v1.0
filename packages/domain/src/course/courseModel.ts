export const hierarchy = ['module', 'topic', 'section', 'page'] as const;
export type NodeKind = typeof hierarchy[number];
const layoutKinds = new Set(['section', 'container', 'columns', 'grid', 'tabs', 'accordion', 'layout-row', 'layout-cell', 'tab-panel']);
export const isLayoutBlock = (kind: string) => layoutKinds.has(kind);

export type Block = {
  id: string;
  parentId: string;
  kind: string;
  fields: Record<string, string>;
  objectiveIds: string[];
  createdAt: number;
  updatedAt: number;
  schemaVersion: 2;
};
export type CourseNode = {
  id: string;
  parentId: string;
  kind: NodeKind;
  icon?: string;
  cover?: string;
  title: string;
  description: string;
  position: number;
  objectiveIds: string[];
  blocks: Block[];
  learningObjectives?: string[];
  createdAt: number;
  updatedAt: number;
  schemaVersion: 2;
};
export type Objective = { id: string; title: string; createdAt: number; updatedAt: number };
export const maxNodeObjectives = 5;
export const maxObjectiveLength = 300;
export type Metadata = { title: string; board: string; grade: string; subject: string; language: string };
export type Course = Metadata & {
  id: string;
  description: string;
  status: 'draft' | 'review' | 'approved' | 'published';
  archived: boolean;
  version: number;
  revision: number;
  objectives: Objective[];
  nodes: CourseNode[];
};
export const metadataFields = {
  title: 'Course title', board: 'Board or curriculum', grade: 'Class or grade',
  subject: 'Subject', language: 'Language',
} satisfies Record<keyof Metadata, string>;
export const id = () => crypto.randomUUID();
export const validId = (value: string) => /^[a-zA-Z0-9_-]{1,128}$/.test(value);
export function newCourse(metadata: Metadata): Course {
  return { ...metadata, id: id(), description: '', status: 'draft', archived: false,
    version: 1, revision: 0, objectives: [], nodes: [] };
}
export function newNode(kind: NodeKind, parentId: string, position: number): CourseNode {
  const now = Date.now();
  return { id: id(), parentId, kind, title: kind === 'page' ? '' : 'New ' + kind, description: '', position,
    blocks: [], objectiveIds: [], createdAt: now, updatedAt: now, schemaVersion: 2 };
}
export function children(course: Pick<Course, 'nodes'>, parentId: string) {
  return course.nodes.filter(node => node.parentId === parentId).sort((a, b) => a.position - b.position);
}
export function descendants(course: Course, root: CourseNode): CourseNode[] {
  return [root, ...children(course, root.id).flatMap(node => descendants(course, node))];
}
export function copyNodes(nodes: CourseNode[], oldRoot: string, newRoot: string) {
  const ids = new Map(nodes.map(node => [node.id, id()]));
  const blockIds = new Map(nodes.flatMap(node => node.blocks.map(block => [block.id, id()] as const)));
  const now = Date.now();
  return nodes.map(node => ({
    ...node,
    id: ids.get(node.id)!,
    parentId: node.parentId === oldRoot ? newRoot : ids.get(node.parentId) ?? node.parentId,
    createdAt: now, updatedAt: now,
    blocks: node.blocks.map(block => ({
      ...block, id: blockIds.get(block.id)!,
      parentId: blockIds.get(block.parentId) ?? ids.get(node.id)!,
      ...(block.kind === 'button' && block.fields.target !== 'url' && {
        fields: { ...block.fields, pageId: ids.get(block.fields.pageId) ?? block.fields.pageId ?? '' },
      }),
      createdAt: now, updatedAt: now,
    })),
  }));
}
export function duplicateCourse(course: Course): Course {
  const fresh = newCourse({ title: course.title.slice(0, 173) + ' (copy)', board: course.board,
    grade: course.grade, subject: course.subject, language: course.language });
  return { ...fresh, description: course.description, objectives: course.objectives,
    nodes: copyNodes(course.nodes, course.id, fresh.id) };
}
