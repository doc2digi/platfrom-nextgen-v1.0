import { LearnerAnalytics } from '../../components/analytics/LearnerAnalytics';
import type { LearnerSession } from '../../../../../packages/domain/src/analytics/learnerAnalytics';
import { LessonInteractionSummary } from '../../components/analytics/LessonInteractionSummary';
import { Interactions } from '../../components/analytics/InteractionExplorer';
import { useEffect, useState } from 'react';
import { useAuth } from '../../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { fetchCreatorInteractionEvents, fetchCreatorLearnerSessions } from '../../../../../packages/infrastructure/src/client/rbacService';
import { formatTime } from '../../../../../packages/domain/src/shared/helpers';

type Session = LearnerSession & {version?:string};

interface Submission {
  projectId?: string;
  learnerId?: string;
  learnerEmail?: string;
  id: string;
  sessionId?: string;
  deploymentId?: string;
  interactionId: string;
  event: string;
  interactionType?: string;
  recordedAt: number;
  attemptNumber?: number;
  answerSeconds?: number;
  learnerName?: string;
  correct?: boolean;
  revision?: {
    question?: string;
    title?: string;
    learnerAnswer?: string;
    correctAnswer?: string;
    options?: { text: string; selected?: boolean; correct?: boolean }[];
  };
}
const completed = (session: Session) => ['Completed', 'Passed'].includes(session.status);
const lessonKey = (session: Session) => session.projectId || session.deploymentId;
const optionText = (submission: Submission, field: 'selected' | 'correct') =>
  submission.revision?.options?.filter(option => option[field]).map(option => option.text).join(', ');

export function AnalyticsScreen() {
  const { accountAccess } = useAuth();
  const { navigate } = useRouter();
  const support = accountAccess.role === 'organization_support';
  const platform = accountAccess.role === 'platform_admin';
  const [sessions, setSessions] = useState<Session[]>([]);
  const [lesson, setLesson] = useState('');
  const [answers, setAnswers] = useState<Submission[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [loadingAnswers, setLoadingAnswers] = useState(false);
  const [sessionError, setSessionError] = useState('');
  const [answerError, setAnswerError] = useState('');
  const [reload, setReload] = useState(0);
  const [learner, setLearner] = useState('');
  const [query,setQuery] = useState('');
  const [tab, setTab] = useState<'lessons' | 'interactions' | 'learners'>('lessons');
  const allLearners = tab === 'learners';

  useEffect(() => {
    let active = true;
    setLoadingSessions(true);
    setSessionError('');
    fetchCreatorLearnerSessions(undefined, true, true).then(result => {
      if (!active) return;
      setSessions(result.sessions);
      setLesson(current => result.sessions.some((session: Session) => lessonKey(session) === current) ? current : '');
    }).catch(() => {
      if (active) setSessionError('Could not load lesson sessions.');
    }).finally(() => {
      if (active) setLoadingSessions(false);
    });
    return () => { active = false; };
  }, [accountAccess.role, accountAccess.orgId, reload]);

  const lessons = new Map(sessions.map(session => [lessonKey(session), session]));
  const projectId = lessons.get(lesson)?.projectId;
  const deploymentId = lessons.get(lesson)?.deploymentId;
  useEffect(() => {
    setAnswers([]);
    setAnswerError('');
    setLoadingAnswers(false);
    if (support || (!allLearners && (!lesson || !projectId))) return;
    let active = true;
    setLoadingAnswers(true);
    fetchCreatorInteractionEvents(allLearners ? undefined : projectId, undefined, true).then(result => {
      if (active) setAnswers(result.events as Submission[]);
    }).catch(() => {
      if (active) setAnswerError('Could not load checkpoint submissions.');
    }).finally(() => {
      if (active) setLoadingAnswers(false);
    });
    return () => { active = false; };
  }, [lesson, projectId, deploymentId, support, reload, accountAccess.orgId, accountAccess.role, allLearners]);

  const lessonSessions = sessions.filter(session => lessonKey(session) === lesson);
  const sessionIds = new Set(lessonSessions.map(session => session.sessionId));
  const deploymentIds = new Set(lessonSessions.map(session => session.deploymentId));
  const lessonEvents = answers.filter(answer => answer.projectId ? answer.projectId === projectId : deploymentIds.has(answer.deploymentId || '') || sessionIds.has(answer.sessionId || '')).map(answer => {
    const session = lessonSessions.find(session => session.sessionId === answer.sessionId || (answer.learnerId ? session.learnerId === answer.learnerId : answer.learnerEmail ? session.learnerEmail === answer.learnerEmail : false));
    return {...answer, projectId:answer.projectId || projectId, lessonTitle:lessons.get(lesson)?.title, learnerId:answer.learnerId || session?.learnerId, learnerName:answer.learnerName || session?.learnerName, learnerEmail:answer.learnerEmail || session?.learnerEmail};
  });
  const submissions = lessonEvents.filter(answer => answer.event === 'completed' && (!learner || answer.sessionId === learner));
  const byQuestion = new Map<string, Submission[]>();
  for (const submission of submissions) {
    const group = byQuestion.get(submission.interactionId) || [];
    group.push(submission);
    byQuestion.set(submission.interactionId, group);
  }
  const questions = [...byQuestion.values()].map(attempts => ({
    attempts,
    wrong: attempts.filter(attempt => attempt.correct === false).length,
    firstMisses: attempts.filter(attempt => attempt.attemptNumber === 1 && attempt.correct === false).length,
  })).sort((a, b) => b.firstMisses - a.firstMisses || b.wrong - a.wrong);
  const done = lessonSessions.filter(completed).length;

  return <main className="mx-auto max-w-5xl space-y-5 px-4 py-6 text-slate-900 sm:px-6">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold">{platform ? 'Platform lesson reports' : support ? 'Learner session support' : 'Lesson reports'}</h1>
        <p className="mt-1 text-sm text-slate-600">Choose a published lesson to review learner progress{support ? '.' : ' and checkpoint answers.'}</p>
      </div>
      <button type="button" disabled={loadingSessions} onClick={() => setReload(value => value + 1)} className="rounded-lg border bg-white px-3 py-2 text-sm font-semibold">Refresh</button>
    </header>
    {!support && <nav aria-label="Lesson report sections" className="flex flex-wrap gap-2">{(['lessons', 'learners', 'interactions'] as const).map(value => <button key={value} aria-pressed={tab === value} onClick={() => setTab(value)} className={`rounded-lg border px-4 py-2 text-sm font-semibold ${tab === value ? 'bg-slate-900 text-white' : 'bg-white'}`}>{value === 'lessons' ? 'Lessons' : value === 'learners' ? 'Individual learners' : 'Interactions'}</button>)}</nav>}
    {!support && tab === 'learners' && <>
      <label className="block text-sm font-semibold">Search learner, email or lesson<input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search learner, email or lesson" className="mt-1 w-full rounded-lg border bg-white p-2"/></label>
      {!loadingSessions && !sessionError && <LearnerAnalytics key={query} sessions={sessions} events={answers} query={query} eventError={answerError} loadingEvents={loadingAnswers}/>}
    </>}
    {sessionError ? <p role="alert">{sessionError} Select Refresh to try again.</p> : loadingSessions ? <p role="status">Loading lesson sessions…</p> :
      lessons.size === 0 ? <p>No learner sessions are available in this workspace.</p> : tab === 'learners' ? null :
      <label className="block max-w-lg text-sm font-semibold">Published lesson
        <select value={lesson} onChange={event => { setLesson(event.target.value); setLearner(''); setAnswers([]); }} className="mt-1 block w-full rounded-lg border bg-white p-2">
          <option value="">Choose a lesson</option>
          {[...lessons].map(([key, session], index) => <option key={key} value={key}>{session.title || `Published lesson ${index + 1}`}{session.version ? ` · Version ${session.version}` : ''}</option>)}
        </select>
      </label>}
    {tab !== 'learners' && lesson && !loadingSessions && !sessionError && <>
      {!support && tab === 'interactions' && <>{answerError ? <p role="alert">{answerError}</p> : loadingAnswers ? <p role="status">Loading interactions...</p> : <Interactions events={lessonEvents}/>}</>}
      <div hidden={!support && tab !== 'lessons'} className="space-y-5">

      <section aria-label="Lesson progress" className="flex flex-wrap gap-x-6 gap-y-2 rounded-xl border bg-white p-4 text-sm">
        <span><strong>{lessonSessions.length}</strong> sessions</span>
        <span><strong>{done}</strong> complete</span>
        <span><strong>{lessonSessions.length - done}</strong> still open</span>
      </section>
      {!support && <LessonInteractionSummary events={lessonEvents} loading={loadingAnswers} error={answerError}/>}
      <section className="rounded-xl border bg-white p-4">
        <h2 className="font-bold">Learners</h2>
        <ul className="mt-2 divide-y">
          {lessonSessions.map(session => <li key={session.sessionId} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
            <div><strong>{session.learnerName || session.learnerEmail || 'Learner'}</strong><p className="text-slate-600">{session.status} · {formatTime(session.timeSpentSeconds)} viewing time</p></div>
            {!support && <button type="button" aria-pressed={learner === session.sessionId} onClick={() => setLearner(current => current === session.sessionId ? '' : session.sessionId)} className="rounded-lg border px-3 py-2">{learner === session.sessionId ? 'Show all answers' : 'Review answers'}</button>}
          </li>)}
        </ul>
      </section>
      {!support && <section aria-label="Checkpoint review" className="rounded-xl border bg-white p-4">
        <h2 className="font-bold">{learner ? 'Selected learner’s answers' : 'Questions to review'}</h2>
        {answerError ? <p role="alert">{answerError} Select Refresh to try again.</p> : loadingAnswers ? <p role="status">Loading answers…</p> : !questions.length ? <p className="mt-2 text-sm">No checkpoint submissions are available for this selection.</p> : <div className="mt-2 divide-y">
          {questions.map(({attempts, wrong, firstMisses}) => {
            const first = attempts[0];
            const answer = attempts.map(item => item.revision?.correctAnswer || optionText(item, 'correct')).find(Boolean);
            const times = attempts.flatMap(item => item.answerSeconds === undefined ? [] : [item.answerSeconds]);
            const average = times.length ? formatTime(Math.round(times.reduce((sum, value) => sum + value, 0) / times.length)) : 'Not recorded';
            return <details key={first.interactionId} className="py-3">
              <summary className="cursor-pointer font-semibold">{first.revision?.question || first.revision?.title || first.interactionType?.replaceAll('-', ' ') || 'Checkpoint'}
                <span className="block text-sm font-normal text-slate-600">{attempts.length} submissions · {wrong} incorrect · {firstMisses} first-try misses · Average answer time {average}</span>
              </summary>
              <p className="mt-3 text-sm"><strong>Correct answer</strong> {answer || 'Unavailable'}</p>
              <ol className="mt-2 space-y-2">{[...attempts].sort((a, b) => a.recordedAt - b.recordedAt).map(item => <li key={item.id} className="rounded-lg bg-slate-50 p-3 text-sm">
                <strong>{item.learnerName || 'Learner'}</strong>
                <p>Attempt {item.attemptNumber || 'unknown'} · {item.correct === true ? 'Correct' : item.correct === false ? 'Incorrect' : 'Ungraded'} · {item.answerSeconds === undefined ? 'Time not recorded' : formatTime(item.answerSeconds)}</p>
                <p>{item.revision?.learnerAnswer || optionText(item, 'selected') || 'Answer not recorded'}</p>
              </li>)}</ol>
            </details>;
          })}
        </div>}
      </section>}
      </div>
    </>}
    {platform && <button type="button" onClick={() => navigate('/admin/platform/activity')} className="text-sm font-semibold underline">Open platform learner activity</button>}
  </main>;
}
