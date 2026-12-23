import { useState } from 'react';
import { Check, Copy, Moon, Sun, Lock, GraduationCap } from 'lucide-react';
import type { InteractiveVideoProject } from '../../../../../../packages/domain/src/project/types';
import { ShareClassroomPlatforms } from './ShareClassroomPlatforms';

interface ShareEmbedTabProps {
  project: InteractiveVideoProject;
  embedUrl?: string;
  onCopy: (text: string) => void;
}

export function ShareEmbedTab({ project, embedUrl: propEmbedUrl, onCopy }: ShareEmbedTabProps) {
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '4:3'>('16:9');
  const [themeMode, setThemeMode] = useState<'dark' | 'light'>('dark');
  const [autoPlay, setAutoPlay] = useState<boolean>(false);
  const [enableLmsGradeSync, setEnableLmsGradeSync] = useState<boolean>(true);
  const [copied, setCopied] = useState<boolean>(false);

  const baseUrl = window.location.origin;
  const embedUrl =
    propEmbedUrl ||
    `${baseUrl}/app/projects/${project.id}/learn?embed=true&theme=${themeMode}&autoplay=${autoPlay ? '1' : '0'}${project.creatorId ? `&creatorId=${encodeURIComponent(project.creatorId)}` : ''}${enableLmsGradeSync ? '&lti=true' : ''}`;

  const embedHtmlCode = `<iframe
  src="${embedUrl}"
  width="100%"
  height="${aspectRatio === '16:9' ? '540' : '480'}"
  frameborder="0"
  allow="autoplay; fullscreen; clipboard-write; encrypted-media"
  allowfullscreen
  title="${project.title.replace(/"/g, '&quot;')}"
  style="border-radius: 0; border: 1px solid rgba(148, 163, 184, 0.5);"
></iframe>`;

  const handleCopy = () => {
    onCopy(embedHtmlCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div className="space-y-6">
      {/* Embed Code Generation Card */}
      <div
        className="p-4 sm:p-6 rounded-2xl border space-y-4"
        style={{
          background: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
              Embed Player Code
            </h3>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              Paste this snippet into Canvas, Moodle, Blackboard, Notion, or your corporate LMS.
            </p>
          </div>
          <button
            type="button"
            className="px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md shadow-orange-500/20"
            onClick={handleCopy}
          >
            {copied ? <Check size={15} /> : <Copy size={15} />}
            <span>{copied ? 'Copied code' : 'Copy embed code'}</span>
          </button>
        </div>

        {/* Customization Options */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          {/* Aspect Ratio */}
          <div
            className="p-3 rounded-xl border space-y-1.5"
            style={{
              background: 'var(--bg-surface-alt)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <span className="text-[11px] font-semibold block" style={{ color: 'var(--text-secondary)' }}>
              Aspect Ratio
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className={`flex-1 py-1 px-2 rounded-lg text-xs font-bold border transition-colors ${
                  aspectRatio === '16:9'
                    ? 'bg-orange-500 text-white border-orange-500'
                    : 'border-slate-700/80 opacity-70 hover:opacity-100'
                }`}
                onClick={() => setAspectRatio('16:9')}
              >
                16:9
              </button>
              <button
                type="button"
                className={`flex-1 py-1 px-2 rounded-lg text-xs font-bold border transition-colors ${
                  aspectRatio === '4:3'
                    ? 'bg-orange-500 text-white border-orange-500'
                    : 'border-slate-700/80 opacity-70 hover:opacity-100'
                }`}
                onClick={() => setAspectRatio('4:3')}
              >
                4:3
              </button>
            </div>
          </div>

          {/* Theme Mode */}
          <div
            className="p-3 rounded-xl border space-y-1.5"
            style={{
              background: 'var(--bg-surface-alt)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <span className="text-[11px] font-semibold block" style={{ color: 'var(--text-secondary)' }}>
              Player Theme
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className={`flex-1 py-1 px-2 rounded-lg text-xs font-bold border transition-colors flex items-center justify-center gap-1 ${
                  themeMode === 'dark'
                    ? 'bg-orange-500 text-white border-orange-500'
                    : 'border-slate-700/80 opacity-70 hover:opacity-100'
                }`}
                onClick={() => setThemeMode('dark')}
              >
                <Moon size={12} />
                <span>Dark</span>
              </button>
              <button
                type="button"
                className={`flex-1 py-1 px-2 rounded-lg text-xs font-bold border transition-colors flex items-center justify-center gap-1 ${
                  themeMode === 'light'
                    ? 'bg-orange-500 text-white border-orange-500'
                    : 'border-slate-700/80 opacity-70 hover:opacity-100'
                }`}
                onClick={() => setThemeMode('light')}
              >
                <Sun size={12} />
                <span>Light</span>
              </button>
            </div>
          </div>

          {/* LMS Grade Sync Toggle */}
          <div
            className="p-3 rounded-xl border flex items-center justify-between gap-2"
            style={{
              background: 'var(--bg-surface-alt)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div>
              <span className="text-[11px] font-semibold block flex items-center gap-1" style={{ color: 'var(--text-primary)' }}>
                <GraduationCap size={12} className="text-orange-400" />
                LMS Grade Sync
              </span>
              <span className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                LTI 1.3 passback
              </span>
            </div>
            <button
              type="button"
              onClick={() => setEnableLmsGradeSync(!enableLmsGradeSync)}
              className={`w-9 h-5 rounded-full transition-colors relative cursor-pointer ${
                enableLmsGradeSync ? 'bg-orange-500' : 'bg-slate-700'
              }`}
            >
              <span
                className={`block w-3.5 h-3.5 rounded-full bg-white transition-transform ${
                  enableLmsGradeSync ? 'translate-x-4.5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>
        </div>

        {/* Code Snippet Box */}
        <div className="relative pt-1">
          <pre
            className="p-3.5 rounded-xl font-mono text-[11px] overflow-x-auto leading-relaxed border select-all"
            style={{
              background: 'var(--bg-surface-alt)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <code>{embedHtmlCode}</code>
          </pre>
        </div>

        {/* Mandatory Auth & Role Reminder */}
        <div
          className="p-3 rounded-xl border flex items-start gap-2.5"
          style={{
            background: 'rgba(245, 158, 11, 0.08)',
            borderColor: 'rgba(245, 158, 11, 0.25)',
          }}
        >
          <Lock size={15} className="text-amber-400 shrink-0 mt-0.5" />
          <p className="text-xs text-slate-300 leading-relaxed">
            <strong className="text-amber-300">Server RBAC & Learner Attribution:</strong> Embedded lessons restrict student accounts to the interactive player mode and securely tag responses to your creator profile on the backend.
          </p>
        </div>
      </div>

      {/* Share to Classroom & Social Platforms */}
      <ShareClassroomPlatforms
        project={project}
        shareUrl={baseUrl + `/app/projects/${project.id}/learn`}
        title={project.title}
        description={project.description}
      />
    </div>
  );
}
