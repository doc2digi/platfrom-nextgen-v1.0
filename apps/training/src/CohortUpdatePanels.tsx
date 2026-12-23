import { useEffect, useRef, useState, type ComponentType } from 'react';
import { ProgramMarkdown, ProgramTextField } from './ProgramCatalog';
import type { CohortUpdate } from './cohortUpdates';
import { formatSprintDate } from './sprints';

type Request = (action: string, fields: Record<string, unknown>) => Promise<any>;

export function CohortUpdateManager({ cohorts, request, Form, Field }: {
  cohorts: { id: string; title: string }[];
  request: Request;
  Form: ComponentType<any>;
  Field: ComponentType<any>;
}) {
  const [cohortId, setCohortId] = useState('');
  return <div className="surface">
    <h2>Cohort announcements</h2>
    <p>Post a schedule change, mentor update, or event reminder for an enrolled cohort.</p>
    {cohorts.length ? <label className="compact-filter">Cohort for announcements
      <select value={cohortId} onChange={event => setCohortId(event.target.value)}>
        <option value="">Choose a cohort</option>
        {cohorts.map(cohort => <option key={cohort.id} value={cohort.id}>{cohort.title}</option>)}
      </select>
    </label> : <p>Create a cohort to post its first announcement.</p>}
    {cohortId && <CohortUpdateEditor key={cohortId} cohortId={cohortId} request={request} Form={Form} Field={Field} />}
  </div>;
}

function CohortUpdateEditor({ cohortId, request, Form, Field }: {
  cohortId: string; request: Request; Form: ComponentType<any>; Field: ComponentType<any>;
}) {
  const [updates, setUpdates] = useState<CohortUpdate[]>();
  const [edit, setEdit] = useState<CohortUpdate>();
  const [version, setVersion] = useState(0);
  const [error, setError] = useState('');
  const editorRef = useRef<HTMLHeadingElement>(null);
  const load = async () => {
    setError('');
    try { setUpdates((await request('cohortUpdates', { cohortId })).updates); }
    catch (reason) { setError((reason as Error).message); }
  };
  useEffect(() => { void load(); }, []);
  return <>
    <h3 ref={editorRef} tabIndex={-1}>{edit ? 'Edit announcement' : 'Post an announcement'}</h3>
    {edit && <button type="button" className="outline" onClick={() => setEdit(undefined)}>Cancel editing</button>}
    <Form key={edit?.id ?? version} action="saveCohortUpdate" extra={{ cohortId, id: edit?.id }} label={edit ? 'Save announcement' : 'Post announcement'} done={async () => {
      setEdit(undefined);
      setVersion(value => value + 1);
      await load();
    }}>
      <Field name="title" label="Announcement title" value={edit?.title} />
      <ProgramTextField name="body" label="Announcement message" value={edit?.body} maxLength={6000} />
      <Field name="eventDate" label="Event or reminder date (optional)" type="date" value={edit?.eventDate} required={false} />
      <p className="muted">Dated updates appear in Upcoming reminders during the seven days before the event and on the day itself. Dates use India time.</p>
      {edit ? <Field name="archived" label="Visibility" value={String(edit.archived)} options={[['false', 'Visible to the cohort'], ['true', 'Archived']]} /> : <input type="hidden" name="archived" value="false" />}
    </Form>
    {error ? <p role="alert">{error} <button className="outline" onClick={load}>Retry</button></p>
      : !updates ? <p role="status">Loading announcements…</p>
      : !updates.length ? <p className="muted">No announcements for this cohort yet.</p>
      : <ul className="record-list">{updates.map(update => <li key={update.id}>
        <div><strong>{update.title}</strong><br/><span className="muted">{update.archived ? 'Archived' : 'Visible'}{update.eventDate && <> · {formatSprintDate(update.eventDate)}</>}</span></div>
        <button type="button" className="outline" aria-label={`Edit announcement: ${update.title}`} onClick={() => {
          setEdit(update);
          requestAnimationFrame(() => editorRef.current?.focus());
        }}>Edit</button>
      </li>)}</ul>}
  </>;
}

export function CohortAnnouncements({ updates, prefix }: { updates: CohortUpdate[]; prefix: string }) {
  if (!updates.length) return null;
  return <div className="surface cohort-announcements">
    <h3>Cohort announcements</h3>
    {[...updates].sort((a, b) => b.publishedAt - a.publishedAt).map(update =>
      <details key={update.id} id={`${prefix}-update-${update.id}`}>
        <summary>{update.title}{update.eventDate && <span className="muted"> · <time dateTime={update.eventDate}>{formatSprintDate(update.eventDate)}</time></span>}</summary>
        <ProgramMarkdown>{update.body}</ProgramMarkdown>
      </details>)}
  </div>;
}
