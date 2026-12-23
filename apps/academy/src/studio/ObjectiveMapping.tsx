import type { Objective } from '../../../../packages/domain/src/course/courseModel';

export function ObjectiveMapping({ objectives, value, change }: { objectives: Objective[]; value: string[]; change: (ids: string[]) => void }) {
  return <fieldset><legend>Learning objectives</legend>{objectives.length ? objectives.map(objective =>
    <label key={objective.id}><input type="checkbox" checked={value.includes(objective.id)} onChange={event =>
      change(event.target.checked ? [...value, objective.id] : value.filter(id => id !== objective.id))}/>
      {objective.title || 'Untitled objective'}</label>) : <p>Define objectives in Course settings.</p>}</fieldset>;
}
