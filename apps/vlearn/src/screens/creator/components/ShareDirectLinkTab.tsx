import { useState } from 'react';
import { Copy, Check, QrCode, ShieldCheck } from 'lucide-react';
import type { InteractiveVideoProject } from '../../../../../../packages/domain/src/project/types';
import { ShareClassroomPlatforms } from './ShareClassroomPlatforms';

type ShareDirectLinkTabProps = {
  project: InteractiveVideoProject;
  shareUrl: string;
  onCopy: (text: string) => void;
};

export function ShareDirectLinkTab({ project, shareUrl, onCopy }: ShareDirectLinkTabProps) {
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);

  const handleCopy = () => {
    onCopy(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const encodedUrl = encodeURIComponent(shareUrl);
  const qrCodeImgUrl = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodedUrl}&bgcolor=0b172a&color=f8fafc`;

  return (
    <div className="space-y-6">
      {/* Shareable Link Box */}
      <div
        className="p-4 sm:p-6 rounded-2xl border space-y-4"
        style={{
          background: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div>
          <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
            Learner Access Link
          </h3>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            Share this link with your students or team members to start the interactive session.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div
            className="flex-1 px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-mono truncate select-all"
            style={{
              background: 'var(--bg-surface-alt)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            {shareUrl}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md shadow-orange-500/20"
              onClick={handleCopy}
            >
              {copied ? <Check size={15} /> : <Copy size={15} />}
              <span>{copied ? 'Copied' : 'Copy link'}</span>
            </button>
            <button
              type="button"
              className="px-3.5 py-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              style={{
                background: 'var(--bg-surface-alt)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
              onClick={() => setShowQr(!showQr)}
              aria-label="Toggle QR Code"
            >
              <QrCode size={15} />
              <span className="hidden sm:inline">QR Code</span>
            </button>
          </div>
        </div>

        {/* QR Code Expansion */}
        {showQr && (
          <div className="pt-4 border-t flex flex-col items-center justify-center space-y-3 animate-fadeIn" style={{ borderColor: 'var(--border-subtle)' }}>
            <div className="p-3 bg-slate-900 rounded-2xl border border-slate-700/80 shadow-xl">
              <img src={qrCodeImgUrl} alt="Lesson QR Code" className="w-44 h-44 rounded-lg object-contain" />
            </div>
            <p className="text-xs text-slate-400 text-center max-w-xs">
              Students can scan this QR code with any mobile camera to log in and participate.
            </p>
          </div>
        )}
      </div>

      {/* Mandatory Authentication & Activity Tracking Notice */}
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
            Authentication Required for Activity Tracking
          </strong>
          <p className="text-xs text-slate-300 leading-relaxed">
            All learners accessing this shared link must sign in or register before watching. This ensures individual quiz responses, timestamps, and lesson completion scores are verified and logged in your creator analytics dashboard.
          </p>
        </div>
      </div>

      {/* One-Click Social / LMS Sharing */}
      <ShareClassroomPlatforms
        project={project}
        shareUrl={shareUrl}
        title="Share to Classroom & Platforms"
      />
    </div>
  );
}
