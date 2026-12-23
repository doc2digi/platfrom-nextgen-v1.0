import React from 'react';
import { GraduationCap, Send, Mail, Users, ExternalLink } from 'lucide-react';
import type { InteractiveVideoProject } from '../../../../../../packages/domain/src/project/types';

type ShareClassroomPlatformsProps = {
  project: InteractiveVideoProject;
  shareUrl: string;
  title?: string;
  description?: string;
};

export function ShareClassroomPlatforms({
  project,
  shareUrl,
  title = 'Share to Classroom & Platforms',
  description,
}: ShareClassroomPlatformsProps) {
  const encodedUrl = encodeURIComponent(shareUrl);
  const encodedTitle = encodeURIComponent(`Interactive Lesson: ${project.title}`);

  const classroomShareUrl = `https://classroom.google.com/share?url=${encodedUrl}`;
  const whatsappShareUrl = `https://api.whatsapp.com/send?text=${encodedTitle}%20${encodedUrl}`;
  const emailShareUrl = `mailto:?subject=${encodedTitle}&body=Join this interactive lesson:%0A%0A${encodedUrl}`;
  const linkedInShareUrl = `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`;
  const twitterShareUrl = `https://twitter.com/intent/tweet?text=${encodedTitle}&url=${encodedUrl}`;

  return (
    <div
      className="p-4 sm:p-6 rounded-2xl border space-y-4"
      style={{
        background: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <div>
        <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
          {title}
        </h3>
        {description && (
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            {description}
          </p>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
        <a
          href={classroomShareUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="p-3 rounded-xl border flex flex-col items-center justify-center gap-2 hover:border-emerald-500/40 hover:bg-emerald-500/10 transition-all text-center group cursor-pointer"
          style={{
            background: 'var(--bg-surface-alt)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <GraduationCap size={20} className="text-emerald-400" />
          <span className="text-[11px] font-bold" style={{ color: 'var(--text-primary)' }}>
            Google Classroom
          </span>
        </a>

        <a
          href={whatsappShareUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="p-3 rounded-xl border flex flex-col items-center justify-center gap-2 hover:border-emerald-500/40 hover:bg-emerald-500/10 transition-all text-center group cursor-pointer"
          style={{
            background: 'var(--bg-surface-alt)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <Send size={20} className="text-emerald-400" />
          <span className="text-[11px] font-bold" style={{ color: 'var(--text-primary)' }}>
            WhatsApp
          </span>
        </a>

        <a
          href={emailShareUrl}
          className="p-3 rounded-xl border flex flex-col items-center justify-center gap-2 hover:border-cyan-500/40 hover:bg-cyan-500/10 transition-all text-center group cursor-pointer"
          style={{
            background: 'var(--bg-surface-alt)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <Mail size={20} className="text-cyan-400" />
          <span className="text-[11px] font-bold" style={{ color: 'var(--text-primary)' }}>
            Email Invite
          </span>
        </a>

        <a
          href={linkedInShareUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="p-3 rounded-xl border flex flex-col items-center justify-center gap-2 hover:border-blue-500/40 hover:bg-blue-500/10 transition-all text-center group cursor-pointer"
          style={{
            background: 'var(--bg-surface-alt)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <Users size={20} className="text-blue-400" />
          <span className="text-[11px] font-bold" style={{ color: 'var(--text-primary)' }}>
            LinkedIn
          </span>
        </a>

        <a
          href={twitterShareUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="p-3 rounded-xl border flex flex-col items-center justify-center gap-2 hover:border-slate-400/40 hover:bg-slate-700/20 transition-all text-center group cursor-pointer"
          style={{
            background: 'var(--bg-surface-alt)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <ExternalLink size={20} className="text-slate-300" />
          <span className="text-[11px] font-bold" style={{ color: 'var(--text-primary)' }}>
            X (Twitter)
          </span>
        </a>
      </div>
    </div>
  );
}
