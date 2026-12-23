import { collection, doc, getDocsFromServer, getDocFromServer, runTransaction, serverTimestamp, query, where, type Firestore } from 'firebase/firestore';
import { hierarchy, isLayoutBlock, validId, type Course, type CourseNode } from '../../../domain/src/course/courseModel.ts';

function checked(value: string) {
  if (!validId(value)) throw new Error('Invalid document ID');
  return value;
}

function equalNode(previous: CourseNode | undefined, next: CourseNode) {
  if (!previous) return false;
  return Object.keys(previous).length === Object.keys(next).length && Object.keys(next).every(key => {
    const field = key as keyof CourseNode;
    return JSON.stringify(previous[field]) === JSON.stringify(next[field]);
  });
}

export class StudioConflict extends Error {
  constructor() { super('This course changed in another session. Reload the saved course or save your edits as a new draft.'); }
}

export function createCourseRepository(db: Firestore) {
  const root = (uid: string) => collection(db, 'studioAuthors', checked(uid), 'courses');
  return {
    async list(uid: string) {
      const snapshot = await getDocsFromServer(query(root(uid), where('schemaVersion', '==', 2)));
      return snapshot.docs.map(record => {
        const data = record.data();
        return { id: record.id, title: String(data.title || 'Untitled'), status: String(data.status || 'draft'),
          subject: String(data.subject || ''), grade: String(data.grade || ''), board: String(data.board || ''),
          archived: data.archived === true, deleting: data.status === 'deleting', updatedAt: data.updatedAt?.toMillis() as number | undefined };
      }).sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
    },
    async load(uid: string, id: string): Promise<Course | null> {
      const ref = doc(root(uid), checked(id));
      const record = await getDocFromServer(ref);
      if (!record.exists()) return null;
      const data = record.data();
      if (data.schemaVersion !== 2 || data.status === 'deleting') return null;
      const entries = await getDocsFromServer(collection(ref, 'nodes'));
      const verified = await getDocFromServer(ref);
      if (!verified.exists() || data.revision !== verified.data().revision ||
        (data.updatedAt && !data.updatedAt.isEqual(verified.data().updatedAt))) throw new StudioConflict();
      const { title, board, grade, subject, language, description, status, version, revision, archived, objectives } = data;
      return { id, title, board, grade, subject, language, description, status, version, revision, archived, objectives,
        nodes: entries.docs.map(entry => {
          const { ownerUid: owner, ...node } = entry.data();
          return { ...node, id: entry.id } as CourseNode;
        }) };
    },
    async save(uid: string, course: Course, baseline: Course | null): Promise<Course> {
      if (course.status !== 'draft') throw new Error('Only draft courses are editable');
      if (!course.title.trim() || course.title.length > 180) throw new Error('Enter a course title of 1 to 180 characters');
      const nodes = new Map(course.nodes.map(node => [checked(node.id), node]));
      if (nodes.size !== course.nodes.length || nodes.size > 200) throw new Error('A course supports up to 200 unique structure items');
      for (const node of nodes.values()) {
        const depth = hierarchy.indexOf(node.kind);
        if (depth < 0 || (depth === 0 ? node.parentId !== course.id : nodes.get(node.parentId)?.kind !== hierarchy[depth - 1]))
          throw new Error('Invalid course structure');
        if (node.blocks.length > 100 || new TextEncoder().encode(JSON.stringify(node)).length > 350_000)
          throw new Error('A page exceeds its storage limit');
        const blocks = new Map(node.blocks.map(block => [checked(block.id), block]));
        if (blocks.size !== node.blocks.length || blocks.has(node.id)) throw new Error('Duplicate block ID');
        for (const block of node.blocks) {
          const visited = new Set([block.id]);
          let parentId = block.parentId;
          while (parentId !== node.id) {
            const parent = blocks.get(parentId);
            if (!parent || visited.has(parentId) || !isLayoutBlock(parent.kind)) {
              const label = block.fields.title || block.kind;
              const problem = !parent ? 'its parent is missing' : visited.has(parentId) ? 'its layout references itself' : 'its parent cannot contain blocks';
              throw new Error(`Cannot save "${node.title}". Check the layout containing "${label}" because ${problem}.`);
            }
            visited.add(parentId);
            parentId = parent.parentId;
          }
        }
      }
      const ref = doc(root(uid), checked(course.id));
      const storedNodes = baseline?.nodes ?? [];
      const original = new Map(storedNodes.map(node => [node.id, node]));
      const { nodes: ignored, id: courseId, ...metadata } = course;
      const revision = course.revision + 1;
      await runTransaction(db, async transaction => {
        const record = await transaction.get(ref);
        const existing = record.data();
        if (record.exists() !== Boolean(baseline) || (existing?.revision ?? 0) !== course.revision ||
          (existing && (existing.schemaVersion !== 2 || existing.status !== 'draft' || existing.archived))) throw new StudioConflict();
        transaction.set(ref, { ...metadata, revision, schemaVersion: 2, ownerUid: uid,
          updatedAt: serverTimestamp(), createdAt: existing?.createdAt ?? serverTimestamp() });
        for (const node of course.nodes) {
          if (equalNode(original.get(node.id), node)) continue;
          transaction.set(doc(ref, 'nodes', node.id), { ...node, ownerUid: uid });
        }
        for (const node of storedNodes) if (!nodes.has(node.id)) transaction.delete(doc(ref, 'nodes', node.id));
      });
      return { ...course, revision };
    },
  };
}



