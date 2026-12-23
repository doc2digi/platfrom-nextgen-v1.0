import { LessonFeatureIcons } from '../../components/project/LessonFeatureIcons';
import { useEffect, useState } from 'react';
import { LessonAssignmentReport } from '../../../../../packages/legacy-shared/src/components/LessonAssignmentReport';
import { useAuth } from '../../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { listCreatorPublishedLessons, type CreatorPublishedLesson } from '../../../../../packages/infrastructure/src/client/deploymentService';
import { PublishedLessonShareActions } from '../../../../../packages/legacy-shared/src/components/PublishedLessonShareActions';
import { DeletePublishedLessonButton } from '../../../../../packages/legacy-shared/src/components/DeletePublishedLessonButton';

export function PublishedLessonsScreen() {
  const { accountAccess } = useAuth();
  const { navigate } = useRouter();
  const [lessons, setLessons] = useState<CreatorPublishedLesson[]>([]);
  const [loading, setLoading] = useState(true), [error, setError] = useState(''), [query, setQuery] = useState(''), [reload, setReload] = useState(0);
  useEffect(() => {
    let active = true; setLoading(true); setError('');
    listCreatorPublishedLessons().then(value => { if (active) setLessons(value); })
      .catch(reason => { if (active) { setLessons([]); setError(reason instanceof Error ? reason.message : 'Unable to load published lessons.'); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload, accountAccess.role, accountAccess.orgId]);
  const filtered = lessons.filter(lesson => `${lesson.title} ${lesson.versionLabel} ${lesson.publisherName}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <main className="min-h-screen bg-[#f6f3ee] p-4 text-[#17231f] sm:p-6">
    <div className="mx-auto max-w-7xl space-y-5">
      <header className="rounded-3xl bg-[#17231f] p-6 text-white">
        <h1 className="text-3xl font-black">Published lessons</h1>
        <p className="mt-2 text-sm text-white/70">{accountAccess.role === 'organization_admin' ? 'Published lessons in your organization.' : accountAccess.scope === 'organization' ? 'Your published lessons in your organization.' : 'Your published individual lessons.'}</p>
      </header>
      <div className="flex flex-wrap gap-3">
        <input aria-label="Search published lessons" placeholder="Search published lessons" value={query} onChange={event => setQuery(event.target.value)} className="min-h-10 flex-1 rounded-xl border bg-white px-3" />
        <button onClick={() => setReload(value => value + 1)} className="rounded-xl border bg-white px-4 py-2 font-bold">Refresh</button>
        <button onClick={() => navigate('/app/projects/new/source')} className="rounded-xl bg-[#fc7303] px-4 py-2 font-bold text-white">Create lesson</button>
      </div>
      {error && <p role="alert" className="rounded-xl bg-rose-50 p-4 text-rose-700">{error}</p>}
      <LessonAssignmentReport initiallyOpen={false} />
      {loading ? <p role="status">Loading published lessons…</p> : !error && <section aria-label="Published lesson list" className="space-y-3">
        {filtered.length ? filtered.map(lesson => <article key={lesson.deploymentId} className="rounded-2xl border bg-white p-5">
          <h2 className="text-lg font-bold">{lesson.title}</h2>
          <p className="mt-1 text-sm text-[#69746e]">Version {lesson.versionLabel} · {lesson.visibility.replaceAll('_', ' ')} · {lesson.publishedAt ? new Date(lesson.publishedAt).toLocaleDateString() : 'Date unavailable'}</p>
          <p className="mt-1 text-sm text-[#69746e]">Published by {lesson.publisherName}{lesson.assessmentEnabled ? ' · Assessment enabled' : ''}</p>
          <LessonFeatureIcons project={lesson} />
          {(lesson.canShare ?? lesson.canManage) && <div className="mt-4 flex flex-wrap gap-2">
            <button className="rounded-xl border px-3 py-2 text-sm font-bold" onClick={() => navigate(`/embed/${lesson.deploymentId}`)}>Preview</button>
            <PublishedLessonShareActions deploymentId={lesson.deploymentId} title={lesson.title} visibility={lesson.visibility} onSharingChanged={visibility => setLessons(current => current.map(item => item.deploymentId === lesson.deploymentId ? { ...item, visibility } : item))} />
            <DeletePublishedLessonButton deploymentId={lesson.deploymentId} title={lesson.title} onDeleted={() => setLessons(current => current.filter(item => item.deploymentId !== lesson.deploymentId))} />
            {lesson.canManage && lesson.projectId && <button className="rounded-xl border px-3 py-2 text-sm font-bold" onClick={() => navigate(`/app/projects/${lesson.projectId}/share`)}>Manage publication</button>}
          </div>}
        </article>) : <p className="rounded-2xl border bg-white p-6">{lessons.length ? 'No published lessons match your search.' : 'No published lessons yet. Publish a lesson to see it here.'}</p>}
      </section>}
    </div>

  </main>;
}
