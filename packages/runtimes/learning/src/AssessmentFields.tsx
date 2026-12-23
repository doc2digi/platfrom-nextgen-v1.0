import { useState } from 'react';
import { assessmentErrors, starterAssessment, twentyMarkTemplate, type Assessment, type WrittenQuestion } from './writtenAssessmentModel';
import { id, type Block } from '../../../domain/src/course/courseModel';

export function AssessmentFields({ block, change }: { block: Block; change: (block: Block) => void }) {
  const [advanced, setAdvanced] = useState(false);
  let model: Assessment;
  try {
    const value = JSON.parse(block.fields.assessment || 'null');
    model = value && Array.isArray(value.sections) && value.sections.every(section => Array.isArray(section?.questions) &&
      section.questions.every(question => Array.isArray(question?.rubric))) ? value : starterAssessment();
  } catch { model = starterAssessment(); }
  const updateFields = (fields: Record<string, string>) => change({
    ...block, updatedAt: Date.now(), fields: { ...block.fields, ...fields },
  });
  const update = (assessment: Assessment) => updateFields({ assessment: JSON.stringify(assessment) });
  function questionAt(section: number, index: number, next: WrittenQuestion) {
    update({ ...model, sections: model.sections.map((item, i) => i === section ?
      { ...item, questions: item.questions.map((question, j) => j === index ? next : question) } : item) });
  }
  const allocated = model.sections.flatMap(section => section.questions).reduce((sum, question) => sum + (Number(question.marks) || 0), 0);
  return <div className="cv-assessment-author studio-form">
    <label>Assessment title<input value={block.fields.title || ''} onChange={event => updateFields({ title: event.target.value })}/></label>
    <label>Instructions<textarea rows={2} value={block.fields.body || ''} onChange={event => updateFields({ body: event.target.value })}/></label>
    <label>Total marks<input type="number" min={1} max={100} value={model.totalMarks ?? ''} onChange={event => update({ ...model, totalMarks: Number(event.target.value) })}/></label>
    <p role="status">{allocated} of {model.totalMarks || 0} marks allocated
      {allocated !== model.totalMarks && (allocated > model.totalMarks ? ` · ${allocated - model.totalMarks} over` : ` · ${model.totalMarks - allocated} unallocated`)}</p>
    {allocated !== model.totalMarks && Number.isInteger(allocated) && allocated >= 1 && allocated <= 100 &&
      <div className="studio-actions"><button type="button" onClick={() => update({ ...model, totalMarks: allocated })}>
        Use {allocated} as total marks
      </button></div>}
    <button type="button" onClick={() => {
      if (model.sections.some(section => section.questions.some(question => question.prompt || question.modelAnswer)) &&
        !window.confirm('Replace the assessment questions with a blank 20-mark template?')) return;
      update(twentyMarkTemplate());
    }}>Use 20-mark template</button>
    {assessmentErrors(block.fields).map(error => <p key={error} role="status">{error}</p>)}
    {model.sections.map((section, i) => <fieldset key={i}><legend>Section {i + 1}</legend>
      <label>Section title<input value={section.title ?? ''} onChange={event => update({
        ...model, sections: model.sections.map((item, j) => j === i ? { ...item, title: event.target.value } : item),
      })}/></label>
      {section.questions.map((question, j) => {
        const rubricPoints = question.rubric.reduce((sum, criterion) => sum + (Number(criterion.points) || 0), 0);
        return <details key={question.id || j}><summary>{question.prompt || 'Question ' + (j + 1)} · {question.marks} marks
          {rubricPoints !== question.marks && ' · Rubric mismatch'}</summary>
        <label>Question prompt<textarea rows={2} value={question.prompt ?? ''} onChange={event => questionAt(i, j, { ...question, prompt: event.target.value })}/></label>
        <label>Marks<input type="number" min={1} max={20} value={question.marks ?? ''} onChange={event => questionAt(i, j, { ...question, marks: Number(event.target.value) })}/></label>
        <label>Model answer<textarea rows={3} value={question.modelAnswer ?? ''} onChange={event => questionAt(i, j, { ...question, modelAnswer: event.target.value })}/></label>
        <label>Acceptable variants (one per line)<textarea rows={2} value={(question.acceptableAnswers ?? []).join('\n')}
          onChange={event => questionAt(i, j, { ...question, acceptableAnswers: event.target.value.split('\n') })}/></label>
        <label>Revision question (optional)<textarea rows={2} value={question.revisionPrompt ?? ''} onChange={event => questionAt(i, j, { ...question, revisionPrompt: event.target.value })}/></label>
        <label>Revision hint (optional)<input value={question.hint ?? ''} onChange={event => questionAt(i, j, { ...question, hint: event.target.value })}/></label>
        <p role="status">Rubric points: {rubricPoints} of {question.marks || 0}</p>
        <div className="studio-actions">
          <button type="button" onClick={() => questionAt(i, j, { ...question, rubric: [...question.rubric, { id: id(), description: '', points: 1 }] })}
            disabled={question.rubric.length >= 12}>Add rubric criterion</button>
          <button type="button" disabled={section.questions.length <= 1} onClick={() => update({ ...model, sections: model.sections.map((item, a) =>
            a === i ? { ...item, questions: item.questions.filter((_, q) => q !== j) } : item) })}>Remove question</button>
        </div>
        {question.rubric.map((criterion, k) => <div className="cv-assessment-criterion" key={criterion.id || k}>
          <label>Criterion {k + 1}<input value={criterion.description ?? ''} onChange={event => questionAt(i, j, { ...question,
            rubric: question.rubric.map((item, c) => c === k ? { ...item, description: event.target.value } : item),
          })}/></label>
          <label>Points<input type="number" min={1} value={criterion.points ?? ''} onChange={event => questionAt(i, j, { ...question,
            rubric: question.rubric.map((item, c) => c === k ? { ...item, points: Number(event.target.value) } : item),
          })}/></label>
          <button type="button" disabled={question.rubric.length <= 1} onClick={() => questionAt(i, j, { ...question,
            rubric: question.rubric.filter((_, c) => c !== k),
          })}>Remove</button>
        </div>)}
      </details>;
      })}
      <div className="studio-actions">
        <button type="button" disabled={model.sections.flatMap(item => item.questions).length >= 15} onClick={() => update({
          ...model, sections: model.sections.map((item, j) => j === i ? { ...item,
            questions: [...item.questions, { ...starterAssessment().sections[0].questions[0], id: id() }],
          } : item),
        })}>Add question</button>
        <button type="button" disabled={model.sections.length <= 1} onClick={() => update({ ...model, sections: model.sections.filter((_, j) => j !== i) })}>Remove section</button>
      </div>
    </fieldset>)}
    <div className="studio-actions"><button type="button" disabled={model.sections.length >= 5 || model.sections.flatMap(item => item.questions).length >= 15}
      onClick={() => update({ ...model, sections: [...model.sections, { title: 'New section',
        questions: [{ ...starterAssessment().sections[0].questions[0], id: id() }],
      }] })}>Add section</button>
      <button type="button" onClick={() => setAdvanced(!advanced)}>{advanced ? 'Hide assessment JSON' : 'Edit assessment JSON'}</button></div>
    {advanced && <label>Assessment JSON<textarea rows={9} spellCheck={false} value={block.fields.assessment ?? ''}
      onChange={event => updateFields({ assessment: event.target.value })}/></label>}
  </div>;
}
