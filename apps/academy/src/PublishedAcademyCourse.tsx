import { useEffect, useState } from 'react';
import { useAuth } from '../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { courseLibraryHref, courseLibraryRequest, type CatalogueCourse, type LibraryScope } from './AcademyCourseLibrary';
import { StudentPage } from '../../../packages/runtimes/learning/src/blockRegistry';
import type { CourseNode } from '../../../packages/domain/src/course/courseModel';
import type { LearnerModuleContext } from '../../../packages/runtimes/learning/src/learnerModuleContext';
import './studio/studio.css';

type PublishedCourse = { course: CatalogueCourse; pages: { id: string; title: string }[]; page: CourseNode; moduleContext?: LearnerModuleContext };

export function PublishedAcademyCourse() {
  const { user, accountAccess } = useAuth();
  const params = new URLSearchParams(window.location.search);
  const scope: LibraryScope = params.get('library') === 'organization' ? 'organization' : 'public';
  const authorId = params.get('author') ?? '';
  const id = params.get('course') ?? '';
  const [pageId, setPageId] = useState(params.get('page') ?? '');
  const [result, setResult] = useState<{ key: string; release?: PublishedCourse; error?: string }>();
  const key = JSON.stringify([scope, authorId, id, pageId, user?.uid, accountAccess?.orgId]);
  useEffect(() => {
    const controller = new AbortController();
    const path = '/' + encodeURIComponent(authorId) + '/' + encodeURIComponent(id) + (pageId ? '?page=' + encodeURIComponent(pageId) : '');
    if (!authorId || !id) setResult({ key, error: 'Course not found.' });
    else void courseLibraryRequest<PublishedCourse>(scope, path, user, controller.signal)
      .then(release => { if (!controller.signal.aborted) setResult({ key, release }); })
      .catch(error => { if (!controller.signal.aborted) setResult({ key, error: error.message }); });
    return () => controller.abort();
  }, [scope, authorId, id, pageId, user, key]);
  const current = result?.key === key ? result : undefined;
  const release = current?.release;
  return <main className="course-catalogue"><a className="catalogue-text-link" href="/app/courses">Back to course libraries</a>
    {!current && <p role="status">Opening course…</p>}
    {current?.error && <p role="alert">{current.error}</p>}
    {release && <>
      <h1>{release.course.title}</h1>
      <label>Lesson <select value={release.page.id} onChange={event => setPageId(event.target.value)}>
        {release.pages.map((page, index) => <option key={page.id} value={page.id}>{index + 1}. {page.title || 'Untitled lesson'}</option>)}
      </select></label>
      <StudentPage key={release.page.id} page={release.page} moduleContext={release.moduleContext} navigation={{
        pageHref: pageId => release.pages.some(page => page.id === pageId) ? courseLibraryHref(scope, release.course, pageId) : undefined,
        openPage: setPageId,
      }}/>
    </>}
  </main>;
}
