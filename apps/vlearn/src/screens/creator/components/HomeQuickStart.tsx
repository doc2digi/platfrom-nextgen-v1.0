import { LessonThumbnail } from '../../../../../../packages/legacy-shared/src/components/LessonThumbnail';
import { ArrowRight, BookOpen, CheckCircle2, Clapperboard, Link2, Play, Sparkles, Youtube } from 'lucide-react';
import { projectRoutes, useRouter } from '../../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import { useProjects } from '../../../../../../packages/legacy-shared/src/app/providers/ProjectProvider';
import { interactionCount as countInteractions, type ProjectListEntry } from '../../../../../../packages/domain/src/project/projectSummary';
import { getProjectThumbnailUrl } from '../../../../../../packages/domain/src/shared/helpers';

type HomeQuickStartProps = {
  templates: ProjectListEntry[];
  onUseTemplate: (templateId: string) => void;
};

export function HomeQuickStart({ templates, onUseTemplate }: HomeQuickStartProps) {
  const { navigate } = useRouter();
  const { draft, updateDraft } = useProjects();
  const startWith = (sourceType: 'youtube' | 'upload') => {
    updateDraft(draft.sourceType && draft.sourceType !== sourceType
      ? { sourceType, sourceValue: '', thumbnailUrl: '' }
      : { sourceType });
    navigate('/app/projects/new/source');
  };

  return (
    <div className="studio-start" data-testid="home-quick-start">
      <section className="studio-start__feature" aria-labelledby="studio-start-title">
        <div className="studio-start__feature-copy">
          <span className="studio-start__eyebrow"><Sparkles size={14} /> YOUR FIRST LESSON STARTS HERE</span>
          <h2 id="studio-start-title">Create your first interactive video lesson.</h2>
          <p>Bring a video. We’ll help you turn it into a lesson learners can watch, explore, and remember.</p>
          <div className="studio-start__feature-points">
            <span><CheckCircle2 size={15} /> Add checkpoints</span>
            <span><CheckCircle2 size={15} /> Organize chapters</span>
            <span><CheckCircle2 size={15} /> Share with learners</span>
          </div>
          <button type="button" className="studio-start__primary" onClick={() => startWith('youtube')}>
            Create interactive lesson <ArrowRight size={17} />
          </button>
        </div>
        <div className="studio-start__art" aria-hidden="true">
          <div className="studio-start__art-orbit" />
          <div className="studio-start__art-video">
            <div className="studio-start__art-video-top"><i /><i /><i /><span>YOUR VIDEO</span></div>
            <div className="studio-start__art-play"><Play size={24} fill="currentColor" /></div>
            <div className="studio-start__art-timeline"><span /></div>
          </div>
          <div className="studio-start__art-question"><span>01</span><div><b>Make it stick</b><small>Add a question at any moment</small></div><CheckCircle2 size={19} /></div>
          <div className="studio-start__art-spark"><Sparkles size={20} /></div>
        </div>
      </section>

      <section className="studio-start__sources" aria-labelledby="studio-sources-title">
        <div className="studio-start__section-heading">
          <div><span className="studio-start__section-kicker">START WITH YOUR VIDEO</span><h3 id="studio-sources-title">How would you like to begin?</h3></div>
        </div>
        <div className="studio-start__source-grid">
          <button type="button" className="studio-start__source studio-start__source--youtube" onClick={() => startWith('youtube')}>
            <span className="studio-start__source-icon"><Youtube size={20} /></span>
            <span className="studio-start__source-copy"><strong>YouTube link</strong><small>Paste a lecture or tutorial</small></span>
            <ArrowRight size={17} className="studio-start__source-arrow" />
          </button>
          <button type="button" className="studio-start__source studio-start__source--link" onClick={() => startWith('upload')}>
            <span className="studio-start__source-icon"><Link2 size={19} /></span>
            <span className="studio-start__source-copy"><strong>Hosted video</strong><small>Add a direct HTTPS video URL</small></span>
            <ArrowRight size={17} className="studio-start__source-arrow" />
          </button>
        </div>
      </section>

      {templates.length > 0 ? (
        <section className="studio-start__library" aria-labelledby="studio-example-lessons-title">
          <div className="studio-start__library-heading">
            <div><span className="studio-start__section-kicker">READY TO MAKE YOUR OWN</span><h3 id="studio-example-lessons-title">Explore example lessons</h3><p>Preview a ready-made lesson, then use it as a starting point.</p></div>
            <span className="studio-start__template-count">{templates.length} {templates.length === 1 ? 'example lesson' : 'example lessons'}</span>
          </div>
          <div className={`studio-start__template-grid${templates.length === 1 ? ' studio-start__template-grid--single' : ''}`}>
            {templates.map((template) => {
              const thumbnail = getProjectThumbnailUrl(template);
              return (
                <article className="studio-start__template-card" key={template.id}>
                  <button type="button" className="studio-start__template-media" onClick={() => navigate(projectRoutes.learn(template.id))} aria-label={`Preview ${template.title}`}>
                    {thumbnail ? <LessonThumbnail src={thumbnail} title={template.title} /> : <span className="studio-start__template-placeholder"><Clapperboard size={30} /></span>}
                    <span className="studio-start__template-play"><Play size={17} fill="currentColor" /></span>
                    <span className="studio-start__template-media-label">Preview lesson</span>
                  </button>
                  <div className="studio-start__template-body">
                    <span className="studio-start__template-tag"><Sparkles size={12} /> EXAMPLE LESSON</span>
                    <h4 title={template.title}>{template.title}</h4>
                    <p>{template.description || 'A ready-made interactive lesson you can adapt for your learners.'}</p>
                    <div className="studio-start__template-bottom"><span><BookOpen size={13} /> {countInteractions(template)} checkpoints</span><button type="button" onClick={() => onUseTemplate(template.id)}>Use example lesson <ArrowRight size={15} /></button></div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ) : (
        <section className="studio-start__no-templates"><BookOpen size={18} /><span>Your lesson drafts and published projects will appear here after you create your first lesson.</span></section>
      )}
    </div>
  );
}
