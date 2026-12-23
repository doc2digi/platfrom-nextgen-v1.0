import { LessonFolderSelect } from '../../../../../packages/legacy-shared/src/components/LessonFolderSelect';
import { getAccountWorkspaceRoutes, isLearnerRole } from '../../../../../packages/domain/src/auth/accountAccess';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownUp, ArrowRight, BookOpen, Check, Clock3, Loader2, Play, RefreshCw, Search, SlidersHorizontal, X } from 'lucide-react';
import { useAuth } from '../../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { getLearnerLibrary, startLibraryLesson, type LearnerLibrary, type LearnerLibraryLesson } from '../../../../../packages/infrastructure/src/client/learnerLibraryService';
import { durationLabel, lessonAction, lessonState, sourceLabel, stateLabels, watchPercent, type LessonState } from './learnerLibraryPresentation';
import { LessonAssignmentSource } from '../../../../../packages/legacy-shared/src/components/LessonAssignmentSource';
import { LessonFeatureIcons } from '../../components/project/LessonFeatureIcons';
import './learner-home.css';
import { LessonThumbnail } from '../../../../../packages/legacy-shared/src/components/LessonThumbnail';
import type { ReactNode } from 'react';
import { learnerFolders } from '../../../../../packages/infrastructure/src/client/learnerFolderService';
import { emptyLearnerFolders, type LearnerFolders, type LearnerFolderAction } from '../../../../../packages/domain/src/project/learnerFolders';
import { LearnerFolderToolbar } from './LearnerFolderToolbar';

type Filter = 'all' | LessonState;
const filters: { id: Filter; label: string }[] = [{ id: 'all', label: 'All video lessons' }, { id: 'active', label: 'In progress' }, { id: 'new', label: 'To start' }, { id: 'review', label: 'To review' }, { id: 'completed', label: 'Completed' }];

function LessonArtwork({ lesson }: { lesson: LearnerLibraryLesson }) {
  return <span className={`learn-artwork learn-artwork--${lesson.visibility}`}>
    <LessonThumbnail src={lesson.thumbnailUrl} title={lesson.title} />
    <span className="learn-artwork__duration"><Clock3 size={12} />{durationLabel(lesson.durationSeconds)}</span>
  </span>;
}
function lessonSource(lesson: LearnerLibraryLesson) {
  if (lesson.exampleLesson) return 'Platform example';
  if (lesson.invited) return 'Invited video lesson';
  return lesson.assigned ? 'Assigned to you' : sourceLabel(lesson);
}

function LessonCard({ lesson, onOpen, busy, opening, folderControl }: { lesson: LearnerLibraryLesson; onOpen: () => void; busy: boolean; opening: boolean; folderControl?: ReactNode }) {
  const state = lessonState(lesson), progress = watchPercent(lesson);
  const showProgress = progress !== null && state !== 'new';
  return <article className="learn-card" aria-label={lesson.title}>
    <div className="learn-card__overview">
      {lesson.invitationPending ? <LessonArtwork lesson={lesson} /> :
        <button type="button" className="learn-card__thumbnail" aria-label={`Open ${lesson.title}`} disabled={busy} onClick={onOpen}>
          <LessonArtwork lesson={lesson} />
        </button>}
      <div className="learn-card__body">
        <div className="learn-card__meta">
          <span>{lessonSource(lesson)}</span>
          <span className={`learn-badge learn-badge--${state}`}>{state === 'completed' && <Check size={11} aria-hidden="true" />}{lesson.invitationPending ? 'Invitation pending' : stateLabels[state]}</span>
          <div className="learn-card__features"><LessonFeatureIcons project={lesson} showDuration={false} /></div>
        </div>
        <h3>{lesson.title}</h3>
        <LessonAssignmentSource lesson={lesson} className="learn-card__assignment" />
      </div>
    </div>
    {lesson.description && <p className="learn-card__description">{lesson.description}</p>}
    {(showProgress || (state === 'completed' && typeof lesson.score === 'number')) && <div className="learn-card__progress">
      {showProgress && <div className="learn-card__watch">
        <div className="learn-progress__caption"><span>Video watched</span><strong>{progress}%</strong></div>
        <progress max={100} value={progress} aria-label={`Video watched for ${lesson.title}`} />
      </div>}
      {state === 'completed' && typeof lesson.score === 'number' && <span className="learn-card__score">Video lesson score: {Math.round(lesson.score)}%</span>}
    </div>}
    <footer className="learn-card__footer">
      {folderControl}
      {lesson.invitationPending ? <p className="learn-card__invitation">Accept the invitation from your email to start.</p> :
        <button className={`learn-card__action learn-card__action--${state}`} type="button" disabled={busy} onClick={onOpen}>
          {opening ? <Loader2 size={15} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : state === 'completed' ? <RefreshCw size={15} aria-hidden="true" /> : <Play size={15} fill="currentColor" aria-hidden="true" />}
          {opening ? 'Opening video lesson...' : lessonAction(lesson)}
        </button>}
    </footer>
  </article>;
}

export function LearnerHomeScreen({ personalOnly = false, catalog = false }: { personalOnly?: boolean; catalog?: boolean }) {
  const { navigate } = useRouter();
  const { accountAccess, user } = useAuth();
  const workspaceRoutes = getAccountWorkspaceRoutes(accountAccess?.role);
  const learner = Boolean(accountAccess && isLearnerRole(accountAccess.role));
  const organization = accountAccess?.role.startsWith('organization_');
  const pageTitle = catalog ? 'Video lesson library' : learner ? 'My video lessons' : 'My learning';
  const [library, setLibrary] = useState<LearnerLibrary | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<{ message: string; lesson: LearnerLibraryLesson } | null>(null);
  const [starting, setStarting] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState('recent');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [folderState, setFolderState] = useState<LearnerFolders>(emptyLearnerFolders);
  const [selectedFolder, setSelectedFolder] = useState('');
  const [folderLoading, setFolderLoading] = useState(true), [folderBusy, setFolderBusy] = useState(false), [folderError, setFolderError] = useState('');
  const folderVersion = useRef(0), folderWrite = useRef(false);
  const loadFolders = useCallback(async () => {
    const version = ++folderVersion.current; setFolderLoading(true); setFolderError('');
    try { const state = await learnerFolders(); if (version === folderVersion.current) setFolderState(state); }
    catch (error) { if (version === folderVersion.current) setFolderError(error instanceof Error ? error.message : 'Unable to load folders.'); }
    finally { if (version === folderVersion.current) setFolderLoading(false); }
  }, []);
  useEffect(() => { if (catalog) return; setFolderState(emptyLearnerFolders()); setSelectedFolder(''); setFolderBusy(false); folderWrite.current = false; void loadFolders(); return () => { folderVersion.current++; }; }, [catalog, loadFolders, user?.uid, accountAccess?.role]);
  const changeFolders = async (action: LearnerFolderAction): Promise<boolean> => {
    if (folderWrite.current || folderLoading) return false;
    folderWrite.current = true; setFolderBusy(true); setFolderError(''); const version = folderVersion.current;
    try { const state = await learnerFolders(action); if (version !== folderVersion.current) return false; setFolderState(state); return true; }
    catch (error) { if (version === folderVersion.current) setFolderError(error instanceof Error ? error.message : 'Unable to save folders.'); return false; }
    finally { if (version === folderVersion.current) { folderWrite.current = false; setFolderBusy(false); } }
  };
  const requestVersion = useRef(0), openingLesson = useRef(false);
  const load = useCallback(async () => {
    const version = ++requestVersion.current;
    setLoading(true); setLoadError(null);
    try {
      const value = await getLearnerLibrary(catalog ? { catalog: true } : { personalOnly: true });
      if (version === requestVersion.current) setLibrary(value);
    } catch (reason) {
      if (version === requestVersion.current) setLoadError(reason instanceof Error ? reason.message : 'Your video lessons could not be loaded. Please try again.');
    } finally { if (version === requestVersion.current) setLoading(false); }
  }, [catalog]);
  useEffect(() => { setLibrary(null); void load(); return () => { requestVersion.current++; }; }, [load, user?.uid, accountAccess?.role, accountAccess?.orgId]);
  const lessons = useMemo(() => {
    const enrolled = library?.enrolled || [];
    const discoverable = library?.discoverable || [];
    const all = [...new Map([...discoverable, ...enrolled].map(lesson => [lesson.deploymentId, lesson])).values()];
    if (catalog) return all.filter(lesson => lesson.visibility === 'free_platform' ||
      (organization && lesson.visibility === 'organization') || lesson.exampleLesson || lesson.invited);
    return all.filter(lesson => lesson.sessionId || (!lesson.exampleLesson && (lesson.assigned || (lesson.invited && !lesson.invitationPending))));
  }, [library, catalog, organization]);
  const counts = useMemo(() => lessons.reduce((result, lesson) => { result[lessonState(lesson)]++; return result; }, { new: 0, active: 0, review: 0, completed: 0 }), [lessons]);
  const nextLesson = useMemo(() => lessons.filter(lesson => !catalog && !lesson.invitationPending && ['active', 'review'].includes(lessonState(lesson))).sort((a, b) => (b.lastActivityAt || 0) - (a.lastActivityAt || 0))[0], [catalog, lessons]);
  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    return lessons.filter(lesson => (!selectedFolder || folderState.lessonFolders[lesson.deploymentId] === selectedFolder) && (filter === 'all' || lessonState(lesson) === filter) && (!term || `${lesson.title} ${lesson.description} ${lessonSource(lesson)}`.toLowerCase().includes(term))).sort((a, b) => sort === 'title' ? a.title.localeCompare(b.title) : sort === 'shortest' ? (a.durationSeconds || Number.MAX_SAFE_INTEGER) - (b.durationSeconds || Number.MAX_SAFE_INTEGER) : (b.lastActivityAt || 0) - (a.lastActivityAt || 0) || a.title.localeCompare(b.title));
  }, [lessons, query, filter, sort, selectedFolder, folderState]);
  const openLesson = async (lesson: LearnerLibraryLesson) => {
    if (openingLesson.current || lesson.invitationPending) return;
    const version = requestVersion.current;
    openingLesson.current = true; setStarting(lesson.deploymentId); setActionError(null);
    try {
      // Validate current access and let the server choose the learner's current session.
      const started = await startLibraryLesson(lesson.deploymentId);
      if (version !== requestVersion.current) return;
      sessionStorage.setItem(`vlearn_active_learner_session_${started.deploymentId}`, started.sessionId);
      navigate(`${workspaceRoutes.learn}/${started.deploymentId}`);
    } catch (reason) { if (version === requestVersion.current) setActionError({ lesson, message: reason instanceof Error ? reason.message : 'This video lesson could not be opened. Please try again.' }); }
    finally { openingLesson.current = false; setStarting(null); }
  };
  const clearFilters = () => { setQuery(''); setFilter('all'); setSelectedFolder(''); };
  return <section className="learn-home" data-testid="learner-home-screen" aria-busy={loading} aria-labelledby="learning-page-title">
    <header className="learn-heading">
      <h1 id="learning-page-title">{pageTitle}</h1>
      <div className="learn-heading__actions">
        {learner && <button type="button" className="learn-activity-link" onClick={() => navigate(catalog ? workspaceRoutes.learn : workspaceRoutes.library)}>{catalog ? "My video lessons" : "Video lesson library"} <ArrowRight size={15} aria-hidden="true" /></button>}
        {!catalog && <button type="button" className="learn-activity-link" onClick={() => navigate(workspaceRoutes.activity)}>My learning activity <ArrowRight size={15} aria-hidden="true" /></button>}
        <button type="button" className="learn-refresh" onClick={() => { void load(); if (!catalog && !folderBusy) void loadFolders(); }} disabled={loading || starting !== null} aria-label={personalOnly ? 'Refresh my learning' : 'Refresh video lessons'}><RefreshCw size={15} className={loading ? 'animate-spin motion-reduce:animate-none' : ''} aria-hidden="true" /><span>{loading && library ? 'Refreshing' : 'Refresh'}</span></button>
      </div>
    </header>
    {loadError && <div className="learn-alert" role="alert"><div><strong>{library ? 'The video lessons could not be refreshed.' : 'We couldn’t load your video lessons.'}</strong><p>{loadError}</p></div><button type="button" disabled={loading} onClick={() => void load()}>Try again</button></div>}
    {actionError && <div className="learn-alert" role="alert"><div><strong>Couldn’t open “{actionError.lesson.title}”</strong><p>{actionError.message}</p></div><button type="button" disabled={starting !== null} onClick={() => void openLesson(actionError.lesson)}>Retry video lesson</button><button type="button" className="learn-alert__dismiss" aria-label="Dismiss video lesson error" onClick={() => setActionError(null)}><X size={16} /></button></div>}
    {nextLesson && <section className="learn-resume" aria-label="Pick up where you left off">
      <div className="learn-resume__art"><LessonThumbnail src={nextLesson.thumbnailUrl} title={nextLesson.title} /></div>
      <div className="learn-resume__body">
        <p className="learn-resume__label">{lessonState(nextLesson) === 'review' ? 'Ready to review' : 'Continue learning'}</p>
        <h2>{nextLesson.title}</h2>
        <LessonAssignmentSource lesson={nextLesson} className="learn-resume__source" />
        <p className="learn-resume__progress">{watchPercent(nextLesson) === null ? stateLabels[lessonState(nextLesson)] : `${watchPercent(nextLesson)}% video watched`}</p>
      </div>
      <button className="learn-resume__action" type="button" disabled={starting !== null} onClick={() => void openLesson(nextLesson)}>
        {starting === nextLesson.deploymentId ? <Loader2 size={16} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Play size={16} fill="currentColor" aria-hidden="true" />}
        {starting === nextLesson.deploymentId ? 'Opening video lesson...' : lessonAction(nextLesson)}
      </button>
    </section>}
    <div className="learn-content"><section id="learning-library" className="learn-library" aria-labelledby="learn-library-title">
      <div className="learn-section-heading"><h2 id="learn-library-title">{catalog ? 'Browse video lessons' : 'All video lessons'}</h2><span>{visible.length} video lesson{visible.length === 1 ? '' : 's'}</span></div>
      {!catalog && <LearnerFolderToolbar state={folderState} selected={selectedFolder} onSelect={setSelectedFolder} onChange={changeFolders} busy={folderBusy} loading={folderLoading} error={folderError} onRetry={() => void loadFolders()} />}
      <div className="learn-library-controls">
        <div className="learn-tools">
          <label className="learn-search"><Search size={17} aria-hidden="true" /><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search video lessons" aria-label="Search video lessons" />{query && <button type="button" onClick={() => setQuery('')} aria-label="Clear search"><X size={15} /></button>}</label>
          <button type="button" className="learn-mobile-filters" aria-expanded={mobileFiltersOpen} aria-controls="learn-filter-options" onClick={() => setMobileFiltersOpen(open => !open)}>
            <SlidersHorizontal size={16} aria-hidden="true" /> Filters
            {(filter !== 'all' || sort !== 'recent') && <span aria-label="Custom filters applied" className="learn-mobile-filters__dot" />}
          </button>
        </div>
        <div id="learn-filter-options" className={`learn-filter-options${mobileFiltersOpen ? ' is-open' : ''}`}>
          <label className="learn-sort"><ArrowDownUp size={15} aria-hidden="true" /><span className="sr-only">Sort video lessons</span><select value={sort} onChange={event => setSort(event.target.value)}><option value="recent">Recently active</option><option value="title">Title A-Z</option><option value="shortest">Shortest first</option></select></label>
          <div className="learn-filters" role="group" aria-label="Filter video lessons by status">{filters.map(item => <button key={item.id} type="button" aria-pressed={filter === item.id} onClick={() => { setFilter(item.id); setMobileFiltersOpen(false); }}>{item.label}{' '}<span>{item.id === 'all' ? lessons.length : counts[item.id]}</span></button>)}</div>
        </div>
      </div>
      <p className="learn-results sr-only" role="status">{loading && !library ? 'Loading your video lessons' : `${visible.length} lesson${visible.length === 1 ? '' : 's'} shown`}</p>
      {loading && !library ? <div className="learn-grid" aria-hidden="true">{[1, 2, 3, 4].map(number => <div className="learn-skeleton" key={number}><div /><span /><span /><span /></div>)}</div> : visible.length ? <div className="learn-grid">{visible.map(lesson => <LessonCard key={lesson.deploymentId} lesson={lesson} busy={starting !== null} opening={starting === lesson.deploymentId} onOpen={() => void openLesson(lesson)} folderControl={!catalog && <LessonFolderSelect className="learn-card__folder" label={`Folder for ${lesson.title}`} folders={folderState.folders} disabled={folderLoading || folderBusy} busy={folderBusy} value={folderState.lessonFolders[lesson.deploymentId] || ''} onChange={folderId => void changeFolders({ action: 'move', deploymentId: lesson.deploymentId, folderId: folderId || null })} />} />)}</div> : !loadError || library ? <div className="learn-empty"><span><BookOpen size={27} strokeWidth={1.5} /></span><h3>{lessons.length ? 'No video lessons match this view' : 'No video lessons yet'}</h3><p>{lessons.length ? 'Try another status, folder, or search term.' : catalog ? 'Public lessons, lessons from your organization, examples, and invitations will appear here.' : 'Start a lesson from the library to see it here. Assigned lessons appear automatically.'}</p>{lessons.length ? <button type="button" onClick={clearFilters}>Clear filters<ArrowRight size={15} /></button> : <button type="button" onClick={() => navigate(catalog ? '/lesson-library' : workspaceRoutes.library)}>{catalog ? 'Browse the public library' : 'Browse video lessons'}<ArrowRight size={15} /></button>}</div> : null}
    </section></div>
  </section>;
}
