import { useEffect, useState, type ComponentType } from 'react';
import type { CohortMember, CohortTeam } from './cohortTeams';

type Request = (action: string, data: Record<string, unknown>) => Promise<any>;
type EditorProps = { request: Request; Form: ComponentType<any>; Field: ComponentType<any> };

export function CohortTeamManager({ cohorts, ...editor }: EditorProps & { cohorts: { id: string; title: string }[] }) {
  const [cohortId, setCohortId] = useState('');
  return <section className="surface">
    <h2>Project teams</h2>
    <p>Assign enrolled participants to teams and give each team its own project repository.</p>
    {cohorts.length ? <label className="compact-filter">Cohort for teams
      <select value={cohortId} onChange={event => setCohortId(event.target.value)}>
        <option value="">Choose a cohort</option>
        {cohorts.map(cohort => <option key={cohort.id} value={cohort.id}>{cohort.title}</option>)}
      </select>
    </label> : <p>Create a cohort before setting up teams.</p>}
    {cohortId && <TeamRoster key={cohortId} cohortId={cohortId} {...editor} />}
  </section>;
}

function TeamRoster({ cohortId, request, Form, Field }: EditorProps & { cohortId: string }) {
  const [roster, setRoster] = useState<{teams: CohortTeam[]; members: CohortMember[]}>();
  const [edit, setEdit] = useState<CohortTeam>();
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function load() {
    try { setRoster(await request('cohortTeams', { cohortId })); }
    catch (reason) { setError((reason as Error).message); }
  }
  useEffect(() => { void load(); }, []);

  async function assign(member: CohortMember, teamId: string | null) {
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await request('assignCohortTeam', { cohortId, enrollmentId: member.id, teamId, expectedTeamId: member.teamId });
      setRoster(current => current && { ...current, members: current.members.map(item =>
        item.id === member.id ? { ...item, teamId, legacyTeam: '' } : item) });
      setMessage(teamId ? 'Team assignment saved.' : 'Participant moved to Unassigned.');
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }

  return <>
    {error && <p role="alert" className="error">{error} <button type="button" className="outline" onClick={() => { setError(''); void load(); }}>Refresh roster</button></p>}
    {message && <p role="status">{message}</p>}
    {!roster ? !error && <p role="status">Loading team roster…</p> : <>
      <p><strong>{roster.members.length}</strong> enrolled · <strong>{roster.members.filter(member => !member.teamId).length}</strong> unassigned · <strong>{roster.teams.length}</strong> teams</p>
      <h3>{edit ? 'Edit team' : 'Create a team'}</h3>
      {edit && <button className="outline" type="button" onClick={() => setEdit(undefined)}>Cancel editing</button>}
      <Form key={edit?.id ?? version} action="saveCohortTeam" extra={{ cohortId, id: edit?.id }} label={edit ? 'Save team' : 'Create team'} done={async () => {
        setEdit(undefined);
        setVersion(current => current + 1);
        setMessage(edit ? 'Team saved.' : 'Team created.');
        await load();
      }}>
        <Field name="name" label="Team name" value={edit?.name} />
        <Field name="repo" label="Team repository URL (optional)" type="url" value={edit?.repo} required={false} />
      </Form>
      {[null, ...roster.teams].map(team => {
        const members = roster.members.filter(member => member.teamId === (team?.id ?? null));
        return <div className="team-roster" key={team?.id ?? 'unassigned'}>
          <div className="action-row"><h3>{team?.name ?? 'Unassigned'} <span className="status-chip">{members.length}</span></h3>
            {team && <button className="outline" type="button" onClick={() => setEdit(team)} aria-label={`Edit team ${team.name}`}>Edit team</button>}
          </div>
          {team?.repo && <a href={team.repo} target="_blank" rel="noopener noreferrer">Open team repository ↗</a>}
          {members.length ? <ul className="record-list">{members.map(member =>
            <MemberAssignment key={member.id} member={member} teams={roster.teams} busy={busy} assign={assign} />)}</ul>
            : <p className="muted">No participants here yet.</p>}
        </div>;
      })}
    </>}
  </>;
}

function MemberAssignment({ member, teams, busy, assign }: {
  member: CohortMember; teams: CohortTeam[]; busy: boolean;
  assign: (member: CohortMember, teamId: string | null) => Promise<void>;
}) {
  const [target, setTarget] = useState('');
  const label = member.name || member.email || 'Enrolled participant';
  const alternatives = teams.filter(team => team.id !== member.teamId);
  return <li>
    <div><strong>{label}</strong>{member.role && <div>{member.role}</div>}
      {member.email && member.name && <div className="muted">{member.email}</div>}
      {!member.teamId && member.legacyTeam && <small className="muted">Previous team label: {member.legacyTeam}</small>}
    </div>
    <div className="action-row team-member-actions">
      {alternatives.length > 0 && <>
        <select aria-label={`Destination team for ${label}`} value={target} disabled={busy} onChange={event => setTarget(event.target.value)}>
          <option value="">Choose a team</option>
          {alternatives.map(team => <option value={team.id} key={team.id}>{team.name}</option>)}
        </select>
        <button type="button" disabled={busy || !target} onClick={() => void assign(member, target)}>{member.teamId ? 'Move' : 'Add'}</button>
      </>}
      {member.teamId && <button type="button" className="outline" disabled={busy} aria-label={`Remove ${label} from team`} onClick={() => void assign(member, null)}>Remove from team</button>}
    </div>
  </li>;
}
