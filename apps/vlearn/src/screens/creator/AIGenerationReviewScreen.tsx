import { useMemo, useState } from 'react';
import { Check, ChevronLeft, Eye, Trash2 } from 'lucide-react';
import { AppScreen } from '../../../../../packages/legacy-shared/src/components/primitives/AppScreen';
import { useProjects } from '../../../../../packages/legacy-shared/src/app/providers/ProjectProvider';
import { projectRoutes, useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';

export function AIGenerationReviewScreen() {
  const { match, navigate } = useRouter();
  const { projects, updateProject } = useProjects();
  const projectId = match.kind === 'editor' ? match.projectId : '';
  const project = projects.find((item) => item.id === projectId);
  const [removed, setRemoved] = useState<string[]>([]);
  const visible = useMemo(() => project?.interactions.filter((item) => !removed.includes(item.id)) || [], [project, removed]);

  if (!project) return <AppScreen eyebrow="AI Review" title="Lesson not found." description="Return to your lessons and choose a project." testId="ai-generation-review-screen"><button className="primary-btn" type="button" onClick={() => navigate('/app/projects')}>Back to lessons</button></AppScreen>;

  const reject = (id: string) => {
    setRemoved((current) => [...current, id]);
    updateProject(project.id, (current) => ({ ...current, interactions: current.interactions.filter((item) => item.id !== id) }));
  };

  return <AppScreen eyebrow="AI Review" title="Approve only what improves the lesson." description="AI output is a draft. Check wording, timing, answers, and learner feedback before publishing." testId="ai-generation-review-screen">
    <div className="stack">
      <div className="row row--between row--wrap"><span className="chip">{visible.length} interactions to review</span><button className="ghost-btn" type="button" onClick={() => navigate(projectRoutes.editTimeline(project.id))}><ChevronLeft size={15} /> Back to editor</button></div>
      {visible.length === 0 ? <div className="panel stack"><h3>No interactions remain.</h3><p className="muted">Return to the editor to add interactions manually or generate another draft.</p></div> : visible.map((item) => <article key={item.id} className="panel stack ai-review-card">
        <div className="ai-review-card__top"><div className="row"><span className="chip">{item.type}</span><time className="ai-review-card__time">{Math.round(item.timestamp)}s</time></div><button className="ghost-btn ai-review-card__reject" type="button" onClick={() => reject(item.id)}><Trash2 size={14} /> Reject</button></div>
        <div className="ai-review-card__body"><h3>{item.title}</h3>{'question' in item && item.question && <p className="ai-review-card__question">{item.question}</p>}{'content' in item && item.content && <p className="muted">{item.content}</p>}</div>
        <div className="ai-review-card__footer"><span className="row muted"><Eye size={14} /> Review in learner preview</span><span className="row ai-review-card__saved"><Check size={14} /> Draft saved</span></div>
      </article>)}
      <button className="primary-btn" type="button" onClick={() => navigate(projectRoutes.editTimeline(project.id))}>Finish review and open editor</button>
    </div>
  </AppScreen>;
}
