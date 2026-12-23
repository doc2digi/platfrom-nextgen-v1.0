import { Clock3, ClipboardCheck, LockKeyhole, Sparkles } from 'lucide-react';
import type { InteractiveVideoProject } from '../../../../../packages/domain/src/project/types';

export function LessonFeatureIcons({ project, showDuration = true, onlyEnabled = false }: { project: Partial<Pick<InteractiveVideoProject, 'duration' | 'publishing' | 'playbackRestrictions' | 'aiTutorEnabled'>> & { assessmentEnabled?: boolean; noSkipEnabled?: boolean; aiHelpEnabled?: boolean }; showDuration?: boolean; onlyEnabled?: boolean }) {
  const assessment = 'assessmentEnabled' in project ? project.assessmentEnabled : 'publishing' in project && project.publishing?.certification?.enabled;
  const noSkip = 'noSkipEnabled' in project ? project.noSkipEnabled : 'playbackRestrictions' in project && project.playbackRestrictions?.sequentialViewing;
  const aiHelp = 'aiHelpEnabled' in project ? project.aiHelpEnabled : project.publishing?.learnerExperience?.showAskAI ?? project.aiTutorEnabled;
  const seconds = Math.max(0, Math.floor(project.duration || 0));
  const duration = seconds >= 3600 ? `${Math.floor(seconds / 3600)}:${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}` : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  const features = [
    { enabled: assessment, Icon: ClipboardCheck, label: 'Assessment' },
    { enabled: noSkip, Icon: LockKeyhole, label: 'No-skip playback' },
    { enabled: aiHelp, Icon: Sparkles, label: 'AI help' },
  ];
  return <div aria-label="Lesson features" className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
    {showDuration && <span title="Video duration" aria-label={`Video duration: ${duration}`} className="inline-flex items-center gap-1 rounded-md bg-black/5 px-2 py-1 text-slate-600 dark:bg-white/10 dark:text-slate-300"><Clock3 size={12} aria-hidden="true" />{duration}</span>}
    {features.filter(feature => !onlyEnabled || feature.enabled).map(({ enabled, Icon, label }) => {
      const status = `${label} ${enabled ? 'enabled' : 'disabled'}`;
      return <span key={label} title={status} aria-label={status} tabIndex={0} className={`relative inline-flex items-center rounded-md border p-1.5 outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${enabled ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-300' : 'border-slate-200 bg-slate-50 text-slate-400 dark:border-white/10 dark:bg-white/5 dark:text-slate-500'}`}><Icon size={14} aria-hidden="true" /><span aria-hidden="true" className={`absolute -right-0.5 -top-0.5 h-1.5 w-1.5 rounded-full ${enabled ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'}`} /></span>;
    })}
  </div>;
}
