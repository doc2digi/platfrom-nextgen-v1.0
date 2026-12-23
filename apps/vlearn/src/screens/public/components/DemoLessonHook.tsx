import { ArrowRight, Play } from 'lucide-react';
import type { PublishedDeployment } from '../../../../../../packages/domain/src/deployment';
import { useRouter } from '../../../../../../packages/legacy-shared/src/app/providers/RouterProvider';

export function DemoLessonHook({ lessons, label = 'Try an interactive demo' }: { lessons: PublishedDeployment[]; label?: string }) {
  const { navigate } = useRouter();
  const lesson = lessons[0];
  if (!lesson) return null;
  return <button type="button" className="landing-screen__inline-action" onClick={() => navigate(`/demo/${lesson.id}` as never)} aria-label={`${label}: ${lesson.manifest.project.title}`}><Play size={15} fill="currentColor" /> {label} <ArrowRight size={15} /></button>;
}
