import { useState } from 'react';
import { acceptProposal, type StudioProposal } from '../../../../packages/application/src/course/studioProposals';
import { AssessmentFields } from '../../../../packages/runtimes/learning/src/AssessmentFields';
import { assessmentErrors } from '../../../../packages/runtimes/learning/src/writtenAssessmentModel';
import { descendants, maxObjectiveLength, metadataFields, type Course } from '../../../../packages/domain/src/course/courseModel';
import { courseDetailFields, courseDetailLimits } from './assistantContract';

export function ProposalReview({ course, proposal, apply, reject }: {
  course: Course; proposal: StudioProposal; apply: (course: Course) => void; reject: () => void;
}) {
  const [objectives, setObjectives] = useState(proposal.changes.objectives);
  const [pageDetails, setPageDetails] = useState(proposal.pageDetails);
  const [courseDetails, setCourseDetails] = useState(proposal.courseDetails);
  const [nodes, setNodes] = useState(proposal.changes.nodes);
  const [objectiveRewrite, setObjectiveRewrite] = useState(proposal.objectiveRewrite);
  const [excluded, setExcluded] = useState<string[]>([]);
  const [error, setError] = useState('');
  const include = (id: string, name: string) => <label className="cv-proposal-include">
    <input type="checkbox" checked={!excluded.includes(id)} onChange={event => setExcluded(current =>
      event.target.checked ? current.filter(item => item !== id) : [...current, id])}/> {name}
  </label>;
  const excludedOutline = new Set(nodes?.filter(node => node.kind === 'module' && excluded.includes(node.id))
    .flatMap(node => descendants({ ...course, nodes: nodes ?? [] }, node).map(item => item.id)));
  const selectedNodes = nodes?.filter(node => !excludedOutline.has(node.id)).map(node =>
    ({ ...node, blocks: node.blocks.filter(block => !excluded.includes(block.id)) }));
  const selectedObjectives = objectives?.filter(item => !excluded.includes(item.id));
  const mapping = proposal.objectiveMapping && { ...proposal.objectiveMapping,
    objectiveIds: proposal.objectiveMapping.objectiveIds.filter(id => !excluded.includes(id)) };
  const hasSelection = Boolean(objectiveRewrite?.text.trim() || courseDetails || pageDetails || selectedObjectives?.length || mapping?.objectiveIds.length ||
    selectedNodes?.some(node => node.blocks.length || !course.nodes.some(item => item.id === node.id)));
  return <section className="studio-form">
    <h3>Review proposal</h3><p>{proposal.summary}</p>
    {objectiveRewrite && <label>Proposed objective rewrite
      <textarea maxLength={maxObjectiveLength} value={objectiveRewrite.text}
        onChange={event => setObjectiveRewrite({ ...objectiveRewrite, text: event.target.value })}/>
    </label>}
    {proposal.replaceAssessmentId && <p>Accepting will update the questions, answers, and rubrics in the selected assessment.</p>}
    {courseDetails && courseDetailFields.map(field => {
      const value = courseDetails[field];
      if (value === undefined) return null;
      const props = { value, maxLength: courseDetailLimits[field],
        onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
          setCourseDetails({ ...courseDetails, [field]: event.target.value }) };
      return <label key={field}>Proposed {field === 'description' ? 'description' : metadataFields[field].toLowerCase()}
        {field === 'description' ? <textarea rows={3} {...props}/> : <input {...props}/>}</label>;
    })}
    {pageDetails && <>
      <label>Proposed page title<input maxLength={240} value={pageDetails.title}
        onChange={event => setPageDetails({ ...pageDetails, title: event.target.value })}/></label>
      <label>Proposed page introduction<textarea rows={2} maxLength={5000} value={pageDetails.description}
        onChange={event => setPageDetails({ ...pageDetails, description: event.target.value })}/></label>
    </>}
    {proposal.objectiveMapping?.objectiveIds.map(id => <div key={id}>
      {include(id, course.objectives.find(item => item.id === id)?.title ?? id)}
    </div>)}
    {objectives?.map((objective, index) => <div key={objective.id}>
      {include(objective.id, 'Include objective ' + (index + 1))}
      <label>Proposed objective {index + 1}
      <input value={objective.title} onChange={event => setObjectives(objectives.map(item =>
        item.id === objective.id ? { ...item, title: event.target.value } : item))}/></label>
    </div>)}
    {nodes?.map(node => <div key={node.id}>
      {node.kind === 'module' && include(node.id, 'Include module and its lessons')}
      <label>Proposed {node.kind}<input value={node.title} onChange={event =>
        setNodes(nodes.map(item => item.id === node.id ? { ...item, title: event.target.value } : item))}/></label>
      {!course.nodes.some(item => item.id === node.id) && <label>Proposed {node.kind} description
        <textarea rows={2} maxLength={5000} value={node.description} onChange={event =>
          setNodes(nodes.map(item => item.id === node.id ? { ...item, description: event.target.value } : item))}/>
      </label>}
      {!!node.learningObjectives?.length && <details><summary>Learning objectives ({node.learningObjectives.length})</summary>
        {node.learningObjectives.map((objective, index) => <label key={index}>Objective {index + 1}
          <input maxLength={maxObjectiveLength} value={objective} onChange={event => setNodes(nodes.map(item => item.id === node.id
            ? { ...item, learningObjectives: node.learningObjectives!.map((value, i) => i === index ? event.target.value : value) }
            : item))}/></label>)}
      </details>}
      {node.blocks.map(block => <details key={block.id}><summary>{block.fields.title || block.kind}</summary>
        {include(block.id, 'Include this block')}
        {block.kind === 'assessment' ? <AssessmentFields block={block} change={next => setNodes(nodes.map(item =>
          item.id !== node.id ? item : { ...item, blocks: item.blocks.map(entry => entry.id === next.id ? next : entry) }))}/>
          : Object.entries(block.fields).map(([field, value]) => <label key={field}>{field}
          <textarea value={value} onChange={event => setNodes(nodes.map(item => item.id !== node.id ? item : {
            ...item, blocks: item.blocks.map(entry => entry.id !== block.id ? entry : {
              ...entry, fields: { ...entry.fields, [field]: event.target.value },
            }),
          }))}/></label>)}</details>)}
    </div>)}
    {error && <p role="alert">{error}</p>}
    <div className="studio-actions"><button type="button" disabled={!hasSelection} onClick={() => {
      if (selectedNodes?.some(node => node.blocks.some(block => block.kind === 'assessment' && assessmentErrors(block.fields).length))) {
        setError('Complete the assessment and fix its mark totals before accepting.'); return;
      }
      try { apply(acceptProposal(course, { ...proposal, pageDetails, courseDetails, objectiveMapping: mapping, objectiveRewrite,
        changes: { objectives: selectedObjectives, nodes: selectedNodes } })); }
      catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
    }}>Accept into draft</button><button onClick={reject}>Reject proposal</button></div>
  </section>;
}
