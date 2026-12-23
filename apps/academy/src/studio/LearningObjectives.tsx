import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { id, maxNodeObjectives, maxObjectiveLength, type Course, type CourseNode } from '../../../../packages/domain/src/course/courseModel';
import { StudioAssistant } from './StudioAssistant';

export function LearningObjectives({ uid, course, node, editable, saved, apply }: {
  uid: string; course: Course; node?: CourseNode; editable: boolean; saved: boolean; apply: (course: Course) => void;
}) {
  const [rewrite, setRewrite] = useState<number>();
  const values = node ? node.learningObjectives ?? [] : course.objectives.map(item => item.title);
  function updateNode(values: string[]) {
    apply({ ...course, nodes: course.nodes.map(item => item.id === node?.id
      ? { ...item, learningObjectives: values, updatedAt: Date.now() } : item) });
  }
  function update(index: number, title: string) {
    if (node) updateNode(values.map((value, i) => i === index ? title : value));
    else apply({ ...course, objectives: course.objectives.map((item, i) =>
      i === index ? { ...item, title, updatedAt: Date.now() } : item) });
  }
  function add() {
    if (node) updateNode([...values, '']);
    else {
      const now = Date.now();
      apply({ ...course, objectives: [...course.objectives, { id: id(), title: '', createdAt: now, updatedAt: now }] });
    }
  }
  return <section className="cv-learning-objectives">
    <h3>{node?.kind === 'page' ? 'Lesson objectives' : 'Learning objectives'}</h3>
    {values.map((value, index) => <div key={index}>
      <label>Objective {index + 1}<input maxLength={maxObjectiveLength} value={value} disabled={!editable}
        onChange={event => update(index, event.target.value)}/></label>
      {editable && <div className="studio-actions">
        <button type="button" disabled={!value.trim()} aria-expanded={rewrite === index}
          onClick={() => setRewrite(rewrite === index ? undefined : index)}>
          <Sparkles size={14} aria-hidden="true"/> {rewrite === index ? 'Close AI rewrite' : 'AI Write objective ' + (index + 1)}
        </button>
        {node && <button type="button" onClick={() => { setRewrite(undefined); updateNode(values.filter((_, i) => i !== index)); }}>Remove objective {index + 1}</button>}
      </div>}
      {editable && rewrite === index && <StudioAssistant uid={uid} course={course} saved={saved}
        fieldAction="rewrite-objective" objective={{ nodeId: node?.id, index }}
        apply={next => { apply(next); setRewrite(undefined); }}/>}
    </div>)}
    {editable && <div className="studio-actions">
      <button type="button" disabled={values.length >= (node ? maxNodeObjectives : 100)} onClick={add}>Add objective</button>
    </div>}
    {editable && !node && <StudioAssistant uid={uid} course={course} saved={saved} fieldAction="objectives" apply={apply}/>}
  </section>;
}
