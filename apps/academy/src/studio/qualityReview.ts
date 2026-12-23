import { registry } from '../../../../packages/runtimes/learning/src/blockRegistry';
import { children, hierarchy, metadataFields, type Course } from '../../../../packages/domain/src/course/courseModel';

export type Issue = { severity: 'Blocker' | 'Warning' | 'Suggestion'; message: string; nodeId?: string; blockId?: string; target?: 'objectives' | 'outline' };
export function review(course: Course): Issue[] {
  const issues: Issue[] = [];
  for (const [key, label] of Object.entries(metadataFields)) {
    if (!course[key as keyof typeof metadataFields].trim()) issues.push({ severity: 'Blocker', message: label + ' is required' });
  }
  if (!course.objectives.some(objective => objective.title.trim())) issues.push({ severity: 'Warning', message: 'Define learning objectives' });
  if (!children(course, course.id).length) issues.push({ severity: 'Blocker', message: 'Add a module', target: 'outline' });
  const objectives = new Set(course.objectives.filter(objective => objective.title.trim()).map(objective => objective.id));
  const covered = new Set<string>();
  const nodes = new Map(course.nodes.map(node => [node.id, node]));
  for (const node of course.nodes) {
    const add = (severity: Issue['severity'], message: string, blockId?: string, target?: Issue['target']) =>
      issues.push({ severity, message, nodeId: node.id, blockId, ...(target && { target }) });
    const depth = hierarchy.indexOf(node.kind);
    if (depth < 0 || (depth === 0 ? node.parentId !== course.id : nodes.get(node.parentId)?.kind !== hierarchy[depth - 1]))
      add('Blocker', 'Structure item references an invalid parent');
    if (!node.title.trim()) add('Blocker', 'Enter a ' + node.kind + ' title');
    if (node.objectiveIds.some(id => !objectives.has(id))) add('Blocker', 'Page references a missing objective');
    if (node.kind !== 'page') {
      if (!children(course, node.id).length) add('Warning', 'Empty ' + node.kind);
      continue;
    }
    if (!node.blocks.some(block => registry[block.kind]?.validate && !registry[block.kind].layout &&
      block.kind !== 'heading' && !registry[block.kind].validate?.(block).length)) add('Blocker', 'Add substantive page content');
    node.objectiveIds.forEach(id => covered.add(id));
    if (objectives.size && !node.objectiveIds.length) add('Suggestion', 'Map the page to an objective', undefined, 'objectives');
    for (const block of node.blocks) {
      const definition = registry[block.kind];
      if (definition && !definition.layout) block.objectiveIds.forEach(id => covered.add(id));
      if (block.kind === 'button' && block.fields.target !== 'url' && block.fields.pageId && nodes.get(block.fields.pageId)?.kind !== 'page')
        add('Blocker', 'Button destination page is missing', block.id);
      if (!definition) add('Blocker', 'Unknown block type', block.id);
      for (const message of definition?.validate?.(block) ?? []) add('Blocker', message, block.id);
      if (block.parentId !== node.id && !node.blocks.some(parent => parent.id === block.parentId && registry[parent.kind]?.layout))
        add('Blocker', 'Block references an invalid container', block.id);
      if (block.objectiveIds.some(id => !objectives.has(id))) add('Blocker', 'Block references a missing objective', block.id);
      if (objectives.size && definition?.activity && !block.objectiveIds.length) add('Warning', 'Map the activity to an objective', block.id, 'objectives');
      if (['image', 'diagram'].includes(block.kind) && !block.fields.alt?.trim()) add('Warning', 'Add alternative text', block.id);
      if (block.kind === 'video' && !block.fields.captions && !block.fields.body?.trim()) add('Warning', 'Add captions and a transcript', block.id);
    }
  }
  for (const objective of course.objectives) {
    if (objectives.has(objective.id) && !covered.has(objective.id))
      issues.push({ severity: 'Warning', message: 'Unmapped objective: ' + objective.title.trim(), target: 'outline' });
  }
  return issues;
}

