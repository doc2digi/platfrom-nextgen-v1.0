import { useId, useState } from 'react';
import { ProgramMarkdown } from './ProgramCatalog';
import { snapshotAttempt, type Attempt } from './submissionAttempts';

export type LoadAttempts = (id: string, before: number | null) => Promise<{
  attempts: Attempt[];
  nextBefore: number | null;
}>;

function AttemptCard({ entry, current }: { entry: Attempt; current: boolean }) {
  return <div className="attempt-card">
    <h4>Attempt {entry.attempt}{current ? ' · Current' : ''}</h4>
    {entry.updatedAt != null && <p className="muted">{new Intl.DateTimeFormat('en-IN', {
      dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata',
    }).format(entry.updatedAt)} IST</p>}
    <p>{entry.status === 'revision' ? 'Changes requested' : entry.status === 'approved' ? 'Approved' : 'Awaiting review'}
      {entry.score != null && <> · {entry.score}/100</>}</p>
    {entry.evidence && <a href={entry.evidence}>View evidence ↗</a>}
    {entry.notes && <><h5>Engineering notes</h5><p>{entry.notes}</p></>}
    <h5>Mentor feedback</h5>
    {entry.feedback ? <ProgramMarkdown>{entry.feedback}</ProgramMarkdown> : <p>Feedback pending.</p>}
  </div>;
}

export function SubmissionHistory({ submission, load }: {
  submission: Partial<Attempt> & { id: string };
  load: LoadAttempts;
}) {
  const latest = snapshotAttempt(submission);
  const panelId = useId();
  const [expanded, setExpanded] = useState(false);
  const [past, setPast] = useState<Attempt[]>([]);
  const [cursor, setCursor] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<number>();
  const previous = past.find(entry => entry.attempt === selected) ?? past[0];

  async function loadPage(before: number | null) {
    setBusy(true);
    setError('');
    try {
      const result = await load(submission.id, before ?? latest.attempt);
      setPast(entries => before === null ? result.attempts : [...entries, ...result.attempts]);
      setCursor(result.nextBefore);
      setLoaded(true);
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (latest.attempt < 2) return null;
  return <div className="submission-history">
    <button className="outline" type="button" aria-expanded={expanded} aria-controls={panelId} onClick={() => {
      setExpanded(!expanded);
      if (!expanded && !loaded && !busy && !error) void loadPage(null);
    }}>Compare attempts · {latest.attempt} submitted</button>
    <div id={panelId} hidden={!expanded}>
    {busy && <p role="status">Loading attempts…</p>}
    {error && <p role="alert">{error} <button type="button" onClick={() => void loadPage(loaded ? cursor : null)}>Retry</button></p>}
    {loaded && !past.length && <p>No earlier attempts available.</p>}
    {previous && <>
      <label className="compact-filter">Compare with
        <select value={previous.attempt} onChange={event => setSelected(Number(event.target.value))}>
          {past.map(entry => <option key={entry.attempt} value={entry.attempt}>Attempt {entry.attempt}</option>)}
        </select>
      </label>
      <div className="attempt-grid">
        <AttemptCard entry={previous} current={false} />
        <AttemptCard entry={latest} current />
      </div>
    </>}
    {cursor !== null && !error && <button className="outline" type="button" disabled={busy} onClick={() => void loadPage(cursor)}>Load older attempts</button>}
    </div>
  </div>;
}
