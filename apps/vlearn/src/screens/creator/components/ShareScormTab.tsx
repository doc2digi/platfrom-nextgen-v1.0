import { useState } from 'react';
import { Download, PackageCheck, ShieldCheck, CheckCircle2 } from 'lucide-react';
import type { InteractiveVideoProject } from '../../../../../../packages/domain/src/project/types';

type ShareScormTabProps = {
  project: InteractiveVideoProject;
  onDownloadScorm: (version: '1.2' | '2004', passingScore: number) => void;
};

export function ShareScormTab({ project, onDownloadScorm }: ShareScormTabProps) {
  const [version, setVersion] = useState<'1.2' | '2004'>('1.2');
  const [passingScore, setPassingScore] = useState<number>(75);
  const [downloading, setDownloading] = useState(false);
  const [completed, setCompleted] = useState(false);

  const handleDownload = () => {
    setDownloading(true);
    setTimeout(() => {
      onDownloadScorm(version, passingScore);
      setDownloading(false);
      setCompleted(true);
      setTimeout(() => setCompleted(false), 3000);
    }, 1200);
  };

  return (
    <div className="space-y-6">
      {/* SCORM Config Box */}
      <div
        className="p-4 sm:p-6 rounded-2xl border space-y-5"
        style={{
          background: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div>
          <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
            SCORM 1.2 / 2004 LMS Package
          </h3>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            Export this interactive video lesson as a standards-compliant SCORM zip package for Moodle, Blackboard, Canvas, CornerStone, or SAP Litmos.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* SCORM Version Selector */}
          <div
            className="p-3.5 rounded-xl border space-y-2"
            style={{
              background: 'var(--bg-surface-alt)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <label className="text-xs font-bold block" style={{ color: 'var(--text-primary)' }}>
              SCORM Specification Version
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className={`py-2 px-3 rounded-lg text-xs font-bold border transition-colors ${
                  version === '1.2'
                    ? 'bg-orange-500 text-white border-orange-500'
                    : 'border-slate-700/80 opacity-70 hover:opacity-100'
                }`}
                onClick={() => setVersion('1.2')}
              >
                SCORM 1.2 (Standard)
              </button>
              <button
                type="button"
                className={`py-2 px-3 rounded-lg text-xs font-bold border transition-colors ${
                  version === '2004'
                    ? 'bg-orange-500 text-white border-orange-500'
                    : 'border-slate-700/80 opacity-70 hover:opacity-100'
                }`}
                onClick={() => setVersion('2004')}
              >
                SCORM 2004 (4th Ed)
              </button>
            </div>
          </div>

          {/* Passing Score Threshold */}
          <div
            className="p-3.5 rounded-xl border space-y-2"
            style={{
              background: 'var(--bg-surface-alt)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                Passing Score Requirement
              </label>
              <span className="text-xs font-bold text-orange-400">{passingScore}%</span>
            </div>
            <input
              type="range"
              min="50"
              max="100"
              step="5"
              value={passingScore}
              onChange={(e) => setPassingScore(Number(e.target.value))}
              className="w-full accent-orange-500 cursor-pointer"
            />
            <p className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>
              LMS status is set to 'Passed' when learner achieves this score across all checkpoints.
            </p>
          </div>
        </div>

        {/* Download Action */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2">
          <div className="text-xs flex items-center gap-1.5" style={{ color: 'var(--text-secondary)' }}>
            <PackageCheck size={16} className="text-emerald-400" />
            <span>Includes manifest (imsmanifest.xml), API wrappers, and checkpoint metadata.</span>
          </div>

          <button
            type="button"
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-lg shadow-orange-500/20 transition-all cursor-pointer"
            onClick={handleDownload}
            disabled={downloading}
          >
            {downloading ? (
              <>
                <span className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                <span>Bundling SCORM package...</span>
              </>
            ) : completed ? (
              <>
                <CheckCircle2 size={16} />
                <span>Package downloaded!</span>
              </>
            ) : (
              <>
                <Download size={16} />
                <span>Download SCORM zip package</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* LMS Authentication & Progress Tracking Notice */}
      <div
        className="p-4 sm:p-5 rounded-2xl border flex items-start gap-3.5"
        style={{
          background: 'rgba(245, 158, 11, 0.08)',
          borderColor: 'rgba(245, 158, 11, 0.25)',
        }}
      >
        <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
          <ShieldCheck size={18} />
        </div>
        <div className="space-y-1">
          <strong className="text-xs sm:text-sm font-bold text-amber-300 block">
            LMS Single Sign-On (SSO) & Activity Reporting
          </strong>
          <p className="text-xs text-slate-300 leading-relaxed">
            The SCORM package automatically bridges learner identity from your LMS (LMSInitialize/cmi.core.student_id) and sends score checkpoints (`cmi.core.score.raw`) directly back into your gradebook upon video completion.
          </p>
        </div>
      </div>
    </div>
  );
}
