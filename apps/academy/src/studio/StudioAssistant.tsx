import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { auth } from '../../../../packages/infrastructure/src/client/firebase';
import { aiAppCheckHeaders } from '../../../../packages/infrastructure/src/client/aiAppCheck';
import { assistantActions, courseDetailFields, defaultOutlineModules, isCourseAssistantAction, maxOutlineModules, type AssistantAction, type AssistantRequest, type AssistantResult, type ObjectiveAddress } from './assistantContract';
import { newBlock } from '../../../../packages/runtimes/learning/src/blockRegistry';
import { children, id, newNode, type Block, type Course, type CourseNode } from '../../../../packages/domain/src/course/courseModel';
import { ProposalReview } from './ProposalReview';
import type { StudioProposal } from '../../../../packages/application/src/course/studioProposals';

export function prepareProposal(course: Course, page: CourseNode | undefined, result: AssistantResult, target?: Block, objective?: ObjectiveAddress): StudioProposal {
  const changes: StudioProposal['changes'] = {};
  if (result.action === 'objectives') {
    const now = Date.now();
    changes.objectives = result.objectives.map(title => ({ id: id(), title, createdAt: now, updatedAt: now }));
  } else if (result.action === 'outline') {
    const nodes: CourseNode[] = [];
    const position = (children(course, course.id).at(-1)?.position ?? -1) + 1;
    const outlineNode = (kind: CourseNode['kind'], parentId: string, position: number, item: { title: string; description: string; objectives: string[] }) =>
      ({ ...newNode(kind, parentId, position), title: item.title, description: item.description, learningObjectives: item.objectives });
    result.outline.forEach((module, index) => {
      const root = outlineNode('module', course.id, position + index, module);
      nodes.push(root);
      module.topics.forEach((topic, index) => {
        const branch = outlineNode('topic', root.id, index, topic);
        nodes.push(branch);
        topic.sections.forEach((section, index) => {
          const group = outlineNode('section', branch.id, index, section);
          nodes.push(group, ...section.pages.map((item, index) => outlineNode('page', group.id, index, item)));
        });
      });
    });
    changes.nodes = nodes;
  } else if (page && result.action === 'assessment') {
    const block = target?.kind === 'assessment' ? target : newBlock('assessment', page.id);
    changes.nodes = [{ ...page, blocks: [{ ...block,
      fields: { title: result.title, body: result.instructions, assessment: JSON.stringify(result.assessment) } }] }];
  } else if (page && 'blocks' in result) {
    changes.nodes = [{ ...page, blocks: result.blocks.map(suggestion => {
      const block = newBlock(suggestion.kind, page.id);
      const values = { ...suggestion, options: suggestion.options.join('\n'), answer: String(suggestion.answer) };
      const fields = Object.fromEntries(Object.keys(block.fields).map(key => [key, values[key as keyof typeof values]]));
      return { ...block, fields, objectiveIds: page.objectiveIds };
    }) }];
  }
  return { id: id(), courseId: course.id, baseRevision: course.revision,
    ...(objective && result.action === 'rewrite-objective' && { objectiveRewrite: { ...objective, text: result.objective } }),
    ...(target?.kind === 'assessment' && result.action === 'assessment' && { replaceAssessmentId: target.id }),
    ...(page && result.action === 'mapping' && { objectiveMapping: { pageId: page.id, objectiveIds: result.objectiveIds } }),
    ...(result.action === 'details' && { courseDetails: Object.fromEntries(
      courseDetailFields.filter(field => !course[field].trim() && result.details[field]).map(field => [field, result.details[field]]),
    ) }),
    ...(page && result.action === 'page' && (result.title || result.description) && {
      pageDetails: { pageId: page.id, title: result.title || page.title, description: result.description || page.description },
    }),
    summary: assistantActions[result.action] + ' suggested by Gemini. Review for accuracy and suitability before adding.', changes };
}

export function StudioAssistant({ uid, course, page, saved, apply, fieldAction, target, objective }: {
  uid: string; course: Course; page?: CourseNode; saved: boolean; apply: (next: Course) => void;
  fieldAction?: 'details' | 'objectives' | 'outline' | 'mapping' | 'assessment' | 'rewrite-objective';
  target?: Block;
  objective?: ObjectiveAddress;
}) {
  const [action, setAction] = useState<AssistantAction>(page ? 'page' : 'outline');
  const [moduleCount, setModuleCount] = useState(defaultOutlineModules);
  const [guidance, setGuidance] = useState('');
  const [proposal, setProposal] = useState<StudioProposal>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const chosenAction = fieldAction ?? action;
  const needsPage = !isCourseAssistantAction(chosenAction);
  const selectedAction = needsPage && !page ? 'outline' : chosenAction;
  const unavailable = !course.title.trim() ? 'Enter a course title first.'
    : !saved ? 'Waiting for the draft to save.'
    : selectedAction === 'details' && courseDetailFields.every(field => course[field].trim()) ? 'All course details are filled.'
    : selectedAction === 'objectives' && course.objectives.length >= 100 ? 'This course has reached its objective limit.'
    : selectedAction === 'mapping' && !page?.blocks.some(block => Object.values(block.fields).some(value => value.trim())) ? 'Add lesson content first.'
    : selectedAction === 'mapping' && !course.objectives.some(item => item.title.trim() && !page?.objectiveIds.includes(item.id)) ? 'Add an unmapped course objective first.'
    : '';

  async function generate() {
    if (busy || unavailable) return;
    setBusy(true);
    setError('');
    try {
      const user = auth.currentUser;
      if (user?.uid !== uid) throw new Error('Your session changed. Sign in again.');
      const input: AssistantRequest = { courseId: course.id, revision: course.revision, action: selectedAction, guidance,
        pageId: needsPage ? page?.id : undefined, blockId: target?.id, objective,
        moduleCount: selectedAction === 'outline' ? moduleCount : undefined };
      const response = await fetch('/api/studio/assistant', { method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + await user.getIdToken(), ...await aiAppCheckHeaders() },
        body: JSON.stringify(input),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Could not generate suggestions.');
      const next = prepareProposal(course, page, result, target, objective);
      if (next.courseDetails && !Object.keys(next.courseDetails).length)
        throw new Error('AI did not find enough information to fill the remaining fields.');
      if (next.objectiveMapping && !next.objectiveMapping.objectiveIds.length)
        throw new Error('No additional objectives matched this lesson.');
      setProposal(next);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not generate suggestions.');
    } finally { setBusy(false); }
  }

  return <section className={fieldAction ? 'cv-settings-ai studio-form' : 'studio-ai-card studio-form'}>
    {!fieldAction && <h3>AI co-designer</h3>}
    {proposal ? saved && proposal.baseRevision === course.revision
      ? <ProposalReview key={proposal.id} course={course} proposal={proposal}
          apply={next => { apply(next); setProposal(undefined); }} reject={() => setProposal(undefined)}/>
      : <><p>The draft changed after this request.</p><button onClick={() => setProposal(undefined)}>Discard suggestion</button></>
      : fieldAction && fieldAction !== 'assessment' && fieldAction !== 'rewrite-objective' ? <>
        <button type="button" className="studio-ai-generate" disabled={busy || !!unavailable} onClick={() => void generate()}>
          <Sparkles size={15} aria-hidden="true"/>{busy ? 'Writing…' : {
            details: 'AI Write course details', objectives: 'AI Write more objectives',
            outline: 'AI Write course outline', mapping: 'AI suggest objective mappings',
          }[fieldAction]}
        </button>
        {unavailable && <small>{unavailable}</small>}
      </> : <form onSubmit={event => { event.preventDefault(); void generate(); }}>
        {!fieldAction && <label>Suggest<select value={selectedAction} onChange={event => setAction(event.target.value as AssistantAction)}>
          {Object.entries(assistantActions).filter(([key]) => key !== 'rewrite-objective').map(([key, label]) => <option key={key} value={key}
            disabled={!page && !isCourseAssistantAction(key as AssistantAction)}>{label}</option>)}
        </select></label>}
        {target && <p>Draft a revision of this assessment, including its questions, model answers, and rubrics.</p>}
        {selectedAction === 'outline' && <label>Number of modules<select value={moduleCount} onChange={event => setModuleCount(Number(event.target.value))}>
          {Array.from({ length: maxOutlineModules }, (_, index) => index + 1).map(count => <option key={count} value={count}>{count}</option>)}
        </select></label>}
        <label>Educator guidance (optional)<textarea rows={2} maxLength={600} value={guidance}
          onChange={event => setGuidance(event.target.value)} placeholder="e.g. Use everyday examples"/></label>
        {unavailable && <p>{unavailable}</p>}
        <button type="submit" className="studio-ai-generate" disabled={busy || !!unavailable}><Sparkles size={15} aria-hidden="true"/>
          {busy ? 'Generating…' : objective ? 'Generate objective rewrite' : target ? 'AI Write assessment revision' : selectedAction === 'page' ? 'Draft this page' : 'Generate suggestion'}
        </button>
      </form>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
