import type { CohortTeam } from './cohortTeams';
import { SubmissionHistory, type LoadAttempts } from './SubmissionHistory';
import { useId, useState, type ComponentType } from 'react';
import { ProgramMarkdown } from './ProgramCatalog';
import { stages } from './policy';
import { chooseNextTask, formatSprintDate, sprintDay, weekOn } from './sprints';
import { reminderWindow, type CohortUpdate } from './cohortUpdates';
import { CohortAnnouncements } from './CohortUpdatePanels';

type Task = { id: string; stage: string; title: string; description: string; resource?: string; sprintWeek?: number | null; dueDate?: string };
type Submission = { id: string; attempt?: number; reviewedAt?: number; updatedAt?: number; taskId: string; status: string; score?: number; feedback?: string; notes?: string; evidence?: string };
type Project = {
  enrollment: { id: string; team: string; role: string };
  cohort: { title: string; product: string; mentor: string; schedule: string; brief: string; repo?: string; resources?: string; sprintStart?: string; sprintGoals?: string; teamManagementEnabled?: boolean };
  tasks: Task[];
  submissions: Submission[];
  updates?: CohortUpdate[];
  team?: CohortTeam | null;
};
export const statusLabel = (status: string) =>
  ({ submitted: 'Submitted', revision: 'Changes requested', approved: 'Approved', accepted: 'Accepted', shortlisted: 'Shortlisted', rejected: 'Not selected', enrolled: 'Enrolled' })[status] ?? status;

export function ProjectBoard({ project, Form, Field, reload, loadAttempts }: {
  project: Project; Form: ComponentType<any>; Field: ComponentType<any>; reload: () => Promise<unknown>; loadAttempts: LoadAttempts;
}) {
  const { enrollment, cohort, tasks, submissions, updates = [], team } = project;
  const teamName = team?.name || (!cohort.teamManagementEnabled && enrollment.team) || 'Team assignment pending';
  const repository = team ? team.repo : cohort.teamManagementEnabled ? '' : cohort.repo;
  const [filter, setFilter] = useState('all');
  const [weekFilter, setWeekFilter] = useState('all');
  const [activeTask, setActiveTask] = useState<string>();
  const taskPrefix = useId();
  const byTask = new Map(submissions.map(submission => [submission.taskId, submission]));
  const approved = tasks.filter(task => byTask.get(task.id)?.status === 'approved').length;
  const today = sprintDay();
  const goals = cohort.sprintGoals?.split(/\r?\n/) ?? [];
  const weeks = [...new Set([...tasks.flatMap(task => task.sprintWeek ? [task.sprintWeek] : []),
    ...goals.flatMap((goal, index) => goal.trim() ? [index + 1] : [])])].sort((a, b) => a - b);
  const currentWeek = weekOn(cohort.sprintStart, today);
  const currentGoal = currentWeek ? goals[currentWeek - 1]?.trim() : '';
  const statuses = new Map(submissions.map(submission => [submission.taskId, submission.status]));
  const next = chooseNextTask(tasks, statuses, currentWeek, today);
  const ordered = [...tasks].sort((a, b) => (a.sprintWeek ?? 99) - (b.sprintWeek ?? 99) || stages.indexOf(a.stage) - stages.indexOf(b.stage));
  const shown = ordered.filter(task => (filter === 'all' || (byTask.get(task.id)?.status ?? 'todo') === filter)
    && (weekFilter === 'all' || String(task.sprintWeek ?? 'unscheduled') === weekFilter));
  const shownGoal = goals[Number(weekFilter) - 1]?.trim();
  const openTask = (id: string) => {
    setFilter('all');
    setWeekFilter('all');
    setActiveTask(id);
    requestAnimationFrame(() => document.getElementById(`${taskPrefix}-${id}`)?.focus());
  };
  const visibleUpdates = updates.filter(update => !update.archived);
  const reminders = [
    ...visibleUpdates.filter(update => reminderWindow(update.eventDate, today)).map(update => ({
      id: `event-${update.id}`, title: update.title, date: update.eventDate, label: 'Cohort event',
      open: () => {
        const details = document.getElementById(`${taskPrefix}-update-${update.id}`) as HTMLDetailsElement | null;
        if (!details) return;
        details.open = true;
        details.querySelector('summary')?.focus();
      },
    })),
    ...tasks.flatMap(task => {
      const status = statuses.get(task.id);
      if (!task.dueDate || !reminderWindow(task.dueDate, today) || status === 'approved' || status === 'submitted') return [];
      return [{id: `task-${task.id}`, title: task.title, date: task.dueDate, label: 'Task due', open: () => openTask(task.id)}];
    }),
  ].sort((a, b) => a.date.localeCompare(b.date));
  return <section className="project-board">
    <div className="project-banner">
      {cohort.product && <p className="eyebrow">{cohort.product}</p>}
      <h2>{cohort.title}</h2>
      <p>{teamName} · {enrollment.role}</p>
      <dl className="project-meta">
        <div><dt>Mentor</dt><dd>{cohort.mentor}</dd></div>
        <div><dt>Schedule</dt><dd>{cohort.schedule}</dd></div>
      </dl>
      <div className="action-row">{repository && <a href={repository}>{team ? "Team repository" : "Project repository"} ↗</a>}{cohort.resources && <a href={cohort.resources}>Learning resources ↗</a>}</div>
    </div>
    <div className="surface next-task">
      <div><p className="eyebrow">NEXT UP</p>
        {currentWeek && weeks.includes(currentWeek) && <p className="current-sprint"><strong>Week {currentWeek}</strong>{currentGoal && <> · {currentGoal}</>}</p>}
        {cohort.sprintStart && today < cohort.sprintStart && <p>Your first sprint starts {formatSprintDate(cohort.sprintStart)}.</p>}
        {next ? <><h3>{next.title}</h3>
          <p>{statuses.get(next.id) === 'revision' ? 'Changes requested' : next.stage}
            {next.sprintWeek ? ` · Week ${next.sprintWeek}` : ''}
            {next.dueDate && <> · {next.dueDate < today ? 'Overdue' : next.dueDate === today ? 'Due today' : 'Due'} <time dateTime={next.dueDate}>{formatSprintDate(next.dueDate)}</time></>}
          </p></> : <p>{tasks.length && approved === tasks.length ? 'All sprint tasks are approved.' : [...statuses.values()].includes('submitted') ? 'Your work is with your mentor. Feedback appears on each task.' : 'No tasks to work on right now.'}</p>}
      </div>
      {next && <button type="button" onClick={() => openTask(next.id)}>Open task</button>}
    </div>
    {reminders.length > 0 && <div className="surface">
      <h3>Upcoming reminders</h3>
      <ul className="record-list">{reminders.map(reminder => <li key={reminder.id}>
        <div><strong>{reminder.title}</strong><br/><span className="muted">{reminder.label} · <time dateTime={reminder.date}>{reminder.date === today ? 'Today' : formatSprintDate(reminder.date)}</time></span></div>
        <button className="outline" type="button" aria-label={`View ${reminder.title}`} onClick={reminder.open}>View</button>
      </li>)}</ul>
    </div>}
    <CohortAnnouncements updates={visibleUpdates} prefix={taskPrefix} />
    <details className="surface"><summary>Project brief</summary><ProgramMarkdown>{cohort.brief}</ProgramMarkdown></details>
    <div className="surface">
      <h3>Sprint tasks</h3>
      {tasks.length ? <>
        <label className="task-progress">{approved} of {tasks.length} tasks approved<progress max={tasks.length} value={approved} /></label>
        <div className="sprint-filters">
        {weeks.length > 0 && <label className="compact-filter">Sprint<select value={weekFilter} onChange={event => setWeekFilter(event.target.value)}>
          <option value="all">All sprints</option>
          {weeks.map(week => <option key={week} value={week}>Week {week}{week === currentWeek ? ' (current)' : ''}</option>)}
          {tasks.some(task => !task.sprintWeek) && <option value="unscheduled">Unscheduled</option>}
        </select></label>}
        <label className="compact-filter">Task status<select value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="all">All tasks</option><option value="todo">To do</option><option value="submitted">Submitted</option>
          <option value="revision">Changes requested</option><option value="approved">Approved</option>
        </select></label></div>
        {shownGoal && <p className="sprint-goal"><strong>Sprint goal</strong><br/>{shownGoal}</p>}
      </> : <p>Your sprint tasks will appear here once they’re assigned.</p>}
      {tasks.length > 0 && !shown.length && <p>No tasks match this filter.</p>}
      <div className="task-list">{shown.map(task => {
        const submission = byTask.get(task.id);
        return <details key={task.id} className="task-card" open={activeTask === task.id}
          onToggle={event => { if (event.currentTarget.open) setActiveTask(task.id); else setActiveTask(current => current === task.id ? undefined : current); }}>
          <summary id={`${taskPrefix}-${task.id}`}><span><small>{task.sprintWeek ? `Week ${task.sprintWeek} · ` : ''}{task.stage}
            {task.dueDate && <> · Due <time dateTime={task.dueDate}>{formatSprintDate(task.dueDate)}</time></>}
          </small><strong>{task.title}</strong></span><span className="status-chip">{submission ? statusLabel(submission.status) : 'To do'}</span></summary>
          <div className="task-body">
            <h4>Acceptance criteria</h4><ProgramMarkdown>{task.description}</ProgramMarkdown>
            {task.resource && <a href={task.resource}>Learning resource ↗</a>}
            {submission && <div className="feedback-panel">
              <h4>Mentor feedback {submission.score != null && <span>· {submission.score}/100</span>}</h4>
              {submission.feedback ? <ProgramMarkdown>{submission.feedback}</ProgramMarkdown> : <p>Feedback will appear here after review.</p>}
              {submission.evidence && <a href={submission.evidence}>View submitted evidence ↗</a>}
            </div>}
            {submission && <SubmissionHistory key={`history-${submission.attempt ?? 1}`} submission={submission} load={loadAttempts} />}
            {submission?.status !== 'approved' && <Form key={`form-${submission?.attempt ?? submission?.status ?? 'new'}`} action="submit" extra={{ enrollmentId: enrollment.id, taskId: task.id }} done={reload} label={submission ? 'Update submission' : 'Submit evidence'}>
              <Field name="evidence" label="Evidence URL" type="url" value={submission?.evidence} />
              <Field name="notes" label="Engineering notes" type="textarea" value={submission?.notes} />
            </Form>}
          </div>
        </details>;
      })}</div>
    </div>
  </section>;
}
