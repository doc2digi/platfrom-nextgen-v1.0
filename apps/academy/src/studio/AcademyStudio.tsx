import { useEffect, useState } from 'react';
import { Archive, ArrowRight, BookOpen, Clock3, Copy, Ellipsis, FilePenLine, LoaderCircle, Plus, RotateCcw, Route, Search, Sparkles, Trash2, X } from 'lucide-react';
import { useAuth } from '../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { replaceStudioEditorUrl, SharedStudioPage } from './PageShare';
import { CourseEditor, StudioHeader } from './CourseEditor';
import { duplicateCourse, metadataFields, newCourse, type Course, type Metadata } from '../../../../packages/domain/src/course/courseModel';
import { studioRepository } from './studioDatabase';
import { updateCourseLifecycle } from './courseManagement';
import './studio.css';
import './studioHome.css';

const empty: Metadata = { title: '', board: '', grade: 'VI', subject: '', language: 'English' };
type Courses = Awaited<ReturnType<ReturnType<typeof studioRepository>['list']>>;
const statuses = [['active', 'All courses'], ['draft', 'Drafts'], ['review', 'In review'], ['approved', 'Approved'], ['published', 'Published'], ['archived', 'Archived']] as const;
const statusNames: Record<string, string> = { draft: 'Draft', review: 'In review', approved: 'Approved', published: 'Published' };
const editDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

function StudioWorkspace({ uid }: { uid: string }) {
  const [courses, setCourses] = useState<Courses>([]);
  const [active, setActive] = useState<Course | null>(null);
  const [editorKey, setEditorKey] = useState(0);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('active');
  const [sort, setSort] = useState('recent');
  const [wizard, setWizard] = useState(0);
  const [metadata, setMetadata] = useState(empty);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const refresh = async () => setCourses(await studioRepository().list(uid));
  async function act(operation: () => Promise<void>) {
    setBusy(true); setError(''); setNotice('');
    try { await operation(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
    finally { setBusy(false); }
  }
  useEffect(() => {
    const requested = new URLSearchParams(location.search).get('course');
    void act(async () => {
      if (requested) open(await read(requested));
      else await refresh();
    });
  }, [uid]);
  async function read(id: string) {
    const course = await studioRepository().load(uid, id);
    if (!course) throw new Error('Course not found');
    return course;
  }
  function open(course: Course) { setActive(course); setEditorKey(key => key + 1); }
  async function create(course: Course) {
    open(await studioRepository().save(uid, course, null));
    setWizard(0);
  }
  function manage(item: Courses[number], action: 'archive' | 'restore' | 'delete') {
    if (action === 'delete' && !window.confirm('Permanently delete "' + item.title + '" and all its lessons? This cannot be undone.')) return;
    void act(async () => {
      try { await updateCourseLifecycle(item.id, action); }
      catch (failure) {
        await refresh().catch(() => undefined);
        throw failure;
      }
      await refresh();
      setNotice(action === 'delete' ? 'Course deleted.' : action === 'archive' ? 'Course moved to Archived.' : 'Course restored.');
    });
  }
  if (active) return <>
    {error && <p className="studio-warning" role="alert">{error}</p>}
    <CourseEditor key={editorKey} uid={uid} initial={active}
      home={() => { replaceStudioEditorUrl(); setActive(null); void act(refresh); }}
      reload={() => act(async () => open(await read(active.id)))}
      saveCopy={course => act(() => create(duplicateCourse(course)))}/>
  </>;

  const activeCourses = courses.filter(item => !item.archived)
    .sort((first, second) => (second.updatedAt ?? 0) - (first.updatedAt ?? 0));
  const latestDraft = activeCourses.find(item => item.status === 'draft');
  const archive = courses.filter(item => item.archived);
  const words = search.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const visible = (filter === 'archived' ? archive : activeCourses).filter(item => {
    const searchable = [item.title, item.subject, item.grade, item.board].join(' ').toLocaleLowerCase();
    return (filter === 'active' || filter === 'archived' || item.status === filter) && words.every(word => searchable.includes(word));
  });
  if (sort === 'title') visible.sort((first, second) => first.title.localeCompare(second.title));
  const openCourse = (id: string) => void act(async () => open(await read(id)));
  const startCourse = () => { setMetadata(empty); setWizard(1); };
  const resetFilters = () => { setSearch(''); setFilter('active'); };
  return <div className="studio-shell studio-home-shell"><StudioHeader/>
    <main className="studio-home">
      <header className="studio-home-heading">
        <h1>Course workspace</h1>
        <div className="studio-home-actions">
          <button type="button" className="studio-home-primary" disabled={busy || wizard > 0} onClick={startCourse}>
            <Plus size={17} aria-hidden="true"/> Create course</button>
        </div>
      </header>
      {error && <p className="studio-warning" role="alert">{error} <button disabled={busy} onClick={() => void act(refresh)}>Refresh courses</button></p>}
      {notice && <p className="studio-home-notice" role="status">{notice}</p>}
      {wizard > 0 && <form className="studio-home-create studio-form" onSubmit={event => {
        event.preventDefault();
        if (wizard === 1) setWizard(2);
        else if (Object.values(metadata).every(value => value.trim())) void act(() => create(newCourse(metadata)));
      }}>
        <div className="studio-home-create-head"><div><span>Step {wizard} of 2</span><h2>{wizard === 1 ? 'Name your course' : 'Curriculum details'}</h2></div>
          <button type="button" className="studio-home-icon" aria-label="Close course setup" disabled={busy} onClick={() => setWizard(0)}><X size={18}/></button></div>
        <div className="studio-home-create-fields">{Object.entries(metadataFields).filter(([key]) => (key === 'title') === (wizard === 1)).map(([key, label], index) =>
          <label key={key}>{label}<input required autoFocus={index === 0} disabled={busy}
            maxLength={key === 'title' ? 180 : 120} value={metadata[key as keyof Metadata]}
            onChange={event => setMetadata({ ...metadata, [key]: event.target.value })}/></label>)}</div>
        <div className="studio-home-actions"><button type="button" className="studio-home-secondary" disabled={busy} onClick={() => setWizard(wizard - 1)}>{wizard === 1 ? 'Cancel' : 'Back'}</button>
          {wizard === 1 && <button type="button" className="studio-home-secondary" disabled={busy || !metadata.title.trim()}
            onClick={() => void act(() => create(newCourse({ title: metadata.title.trim(), board: '', grade: '', subject: '', language: '' })))}>
            <Sparkles size={16} aria-hidden="true"/> Start with AI Write
          </button>}
          <button type="submit" className="studio-home-primary" disabled={busy}>{wizard === 1 ? 'Continue' : 'Create draft'} <ArrowRight size={16} aria-hidden="true"/></button></div>
      </form>}
      {latestDraft && !wizard && <section className="studio-home-resume" aria-label="Most recent draft">
        <div className="studio-home-resume-icon"><FilePenLine aria-hidden="true" size={24}/></div>
        <div className="studio-home-resume-text"><p>Most recent draft</p><h2>{latestDraft.title}</h2>
          {!!latestDraft.updatedAt && <time dateTime={new Date(latestDraft.updatedAt).toISOString()}>Edited {editDate.format(latestDraft.updatedAt)}</time>}</div>
        <button className="studio-home-secondary" type="button" onClick={() => openCourse(latestDraft.id)} disabled={busy}>
          Resume draft <ArrowRight size={16} aria-hidden="true"/></button>
      </section>}
      <section className="studio-home-library">
        <div className="studio-home-library-head"><h2>My courses</h2><div className="studio-home-controls">
          <div className="studio-home-search"><Search size={17} aria-hidden="true"/><input type="search" aria-label="Search courses" placeholder="Search courses"
            value={search} onChange={event => setSearch(event.target.value)}/></div>
          <select aria-label="Sort courses" value={sort} onChange={event => setSort(event.target.value)}>
            <option value="recent">Recently edited</option><option value="title">Title A–Z</option>
          </select></div>
        </div>
        <div className="studio-home-filters" role="group" aria-label="Filter courses">{statuses.map(([value, label]) => {
          const count = value === 'archived' ? archive.length :
            value === 'active' ? activeCourses.length : activeCourses.filter(item => item.status === value).length;
          return <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>
            {label}{(!busy || activeCourses.length > 0) && <span>{count}</span>}</button>;
        })}</div>
        {busy && <p className="studio-home-loading" role="status"><LoaderCircle size={16} className="academy-loading-icon" aria-hidden="true"/>{courses.length ? 'Working…' : 'Loading courses…'}</p>}
        {!visible.length && !busy && !error && <div className="studio-home-empty"><BookOpen size={26} aria-hidden="true"/>
          <p>{filter === 'archived' && !archive.length ? 'No archived courses.' :
            courses.length ? 'No matching courses' : 'Create a course to begin.'}</p>
          {!!courses.length && <button type="button" className="studio-home-secondary" onClick={resetFilters}>
            {filter === 'archived' ? 'Show active courses' : 'Clear filters'}</button>}
        </div>}
        <div className="studio-home-cards">{visible.map(item => <article className="studio-home-course" key={item.id}>
          <div className="studio-home-course-top"><span className="studio-home-course-icon"><BookOpen size={20} aria-hidden="true"/></span>
            <span className="studio-home-course-status" data-status={item.archived ? 'archived' : item.status}>
              {item.deleting ? 'Deletion pending' : item.archived ? 'Archived' : statusNames[item.status] ?? item.status}</span></div>
          <h3>{item.title}</h3>
          <p className="studio-home-course-meta">{[item.subject, item.grade && 'Grade ' + item.grade, item.board].filter(Boolean).join(' · ')}</p>
          <div className="studio-home-course-footer">
            {!!item.updatedAt && <time dateTime={new Date(item.updatedAt).toISOString()}><Clock3 size={13} aria-hidden="true"/> {editDate.format(item.updatedAt)}</time>}
            <details className="studio-home-course-menu" onClick={event => {
              if (event.target instanceof Element && event.target.closest('button')) event.currentTarget.open = false;
            }} onKeyDown={event => {
              if (event.key === 'Escape') {
                event.currentTarget.open = false;
                event.currentTarget.querySelector('summary')?.focus();
              }
            }}>
              <summary className="studio-home-icon" aria-label={'Actions for ' + item.title}><Ellipsis size={18}/></summary>
              <div>
                {!item.deleting && <>
                  <button type="button" disabled={busy} onClick={() => void act(async () => create(duplicateCourse(await read(item.id))))}><Copy size={15}/> Duplicate course</button>
                  {item.archived
                    ? <button type="button" disabled={busy} onClick={() => manage(item, 'restore')}><RotateCcw size={15}/> Restore course</button>
                    : <button type="button" disabled={busy} onClick={() => manage(item, 'archive')}><Archive size={15}/> Archive course</button>}
                </>}
                <button type="button" className="studio-home-delete" disabled={busy} onClick={() => manage(item, 'delete')}>
                  <Trash2 size={15}/> {item.deleting ? 'Retry deletion' : 'Delete permanently'}</button>
              </div>
            </details>
          </div>
          <button type="button" className="studio-home-course-open" disabled={busy || item.deleting} onClick={() => openCourse(item.id)}>
            {item.status === 'draft' && !item.archived ? 'Continue editing' : 'Open course'} <ArrowRight size={16} aria-hidden="true"/></button>
        </article>)}</div>
      </section>
    </main>
  </div>;
}

export function AcademyStudio() {
  const { user } = useAuth();
  const query = new URLSearchParams(location.search);
  const authorId = query.get('author');
  const courseId = query.get('course');
  const pageId = query.get('page');
  if (user && authorId && courseId && pageId) return <SharedStudioPage address={{ authorId, courseId, pageId }}/>;
  return user ? <StudioWorkspace key={user.uid} uid={user.uid}/>
    : <div className="studio-shell"><StudioHeader/><p>Sign in to open Academy Studio.</p></div>;
}

