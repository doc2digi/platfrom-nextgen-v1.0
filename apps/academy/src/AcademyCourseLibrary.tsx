import { useEffect, useState } from 'react';
import { useAuth } from '../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { AcademyCourseCatalogue } from './AcademyCourseCatalogue';

export type LibraryScope = 'public' | 'organization';
export type CatalogueCourse = { id: string; authorId: string; title: string; description: string; subject: string; grade: string; language: string };

export async function courseLibraryRequest<T>(scope: LibraryScope, path: string, user?: { getIdToken: () => Promise<string> } | null,
  signal?: AbortSignal): Promise<T> {
  if (scope === 'organization' && !user) throw new Error('Sign in with your Academy organization account.');
  const headers = scope === 'organization' ? { Authorization: 'Bearer ' + await user!.getIdToken() } : undefined;
  const response = await fetch('/api/course-library/' + scope + path, { headers, signal });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) throw new Error(body?.message || 'Unable to load Academy courses.');
  return body;
}

export function courseLibraryHref(scope: LibraryScope, course: Pick<CatalogueCourse, 'id' | 'authorId'>, page?: string) {
  return '/app/course?' + new URLSearchParams({ library: scope, author: course.authorId, course: course.id, ...(page && { page }) });
}

export function AcademyCourseLibrary() {
  const { user, accountAccess } = useAuth();
  const organization = Boolean(user && accountAccess?.role.startsWith('organization_') &&
    accountAccess.orgId && accountAccess.permissions.canUseLearnerMode);
  const [selection, setSelection] = useState<LibraryScope>('public');
  const scope = organization ? selection : 'public';
  const requestKey = JSON.stringify([scope, scope === 'organization' ? user?.uid : undefined, scope === 'organization' ? accountAccess?.orgId : undefined]);
  const [result, setResult] = useState<{ key: string; courses?: CatalogueCourse[]; error?: string }>();
  const [query, setQuery] = useState('');
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void courseLibraryRequest<{ courses: CatalogueCourse[] }>(scope, '', user, controller.signal)
      .then(({ courses }) => { if (!controller.signal.aborted) setResult({ key: requestKey, courses }); })
      .catch(error => { if (!controller.signal.aborted) setResult({ key: requestKey, error: error.message }); });
    return () => controller.abort();
  }, [requestKey, scope, attempt, user]);
  const current = result?.key === requestKey ? result : undefined;
  const visible = current?.courses?.filter(course => [course.title, course.description, course.subject, course.grade, course.language]
    .join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const browse = <section aria-labelledby="published-course-library">
    <div className="catalogue-library-heading">
      <h2 id="published-course-library">{scope === 'organization' ? 'Organization course library' : 'Public course library'}</h2>
      {organization && <div className="catalogue-tabs" role="group" aria-label="Course libraries">
        {(['public', 'organization'] as const).map(item => <button type="button" key={item} aria-pressed={scope === item}
          onClick={() => { setSelection(item); setQuery(''); }}>{item === 'public' ? 'Public courses' : 'Organization courses'}</button>)}
      </div>}
    </div>
    {current?.courses && current.courses.length > 0 && <label className="catalogue-search">
      <span className="catalogue-sr">Search published courses</span><input type="search" placeholder="Search published courses" value={query}
        onChange={event => setQuery(event.target.value)}/>
    </label>}
    {!current && <p role="status">Loading published courses…</p>}
    {current?.error && <p role="alert">{current.error} <button type="button" onClick={() => { setResult(undefined); retry(value => value + 1); }}>Try again</button></p>}
    {visible?.length === 0 && <p>{query.trim() ? 'No published courses match your search.' : scope === 'organization'
      ? 'Your organization hasn’t published any courses to this library yet.' : 'Browse Academy’s Python courses below.'}</p>}
    {!!visible?.length && <div className="catalogue-grid">{visible.map(course => <article key={course.authorId + '/' + course.id}
      className="catalogue-course"><div className="catalogue-course__body">
        <div className="catalogue-course__meta">{[course.subject, course.grade, course.language].filter(Boolean).join(' · ')}</div>
        <h3>{course.title}</h3><p>{course.description}</p>
        <a className="catalogue-course__action" href={courseLibraryHref(scope, course)}>Open course</a>
      </div></article>)}</div>}
  </section>;
  return scope === 'public' ? <AcademyCourseCatalogue discovery={browse}/>
    : <main className="course-catalogue"><h1>Courses for your organization</h1>{browse}</main>;
}
