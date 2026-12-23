import React, { useState, useRef, useEffect } from 'react';
import type { TranscriptSegment } from '../../../../../../../packages/domain/src/project/types';
import { formatTime } from '../../../../../../../packages/domain/src/shared/helpers';
import { Search, Copy, Check, Subtitles } from 'lucide-react';

interface TranscriptPanelProps {
  transcript: TranscriptSegment[];
  currentTime: number;
  onSeek: (time: number) => void;
  autoScroll?: boolean;
}

export const TranscriptPanel: React.FC<TranscriptPanelProps> = ({
  transcript = [],
  currentTime,
  onSeek,
  autoScroll = true,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const activeLineRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Filter segments by search query
  const filteredSegments = transcript.filter((seg) =>
    searchQuery ? seg.text.toLowerCase().includes(searchQuery.toLowerCase()) : true,
  );

  // Auto-scroll active line into view
  useEffect(() => {
    if (autoScroll && activeLineRef.current && containerRef.current && !searchQuery) {
      activeLineRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
    }
  }, [currentTime, autoScroll, searchQuery]);

  const handleCopyTranscript = () => {
    const text = transcript
      .map((seg) => `[${formatTime(seg.startTime)}] ${seg.text}`)
      .join('\n\n');

    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-4 p-4 text-slate-100 text-xs sm:text-sm animate-fadeIn">
      {/* Search and Action Bar */}
      <div className="flex items-center justify-between gap-2">
        <div className="relative flex-1">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search transcript..."
            className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-800/80 border border-slate-700/80 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-orange-500"
          />
        </div>

        {transcript.length > 0 && (
          <button
            type="button"
            onClick={handleCopyTranscript}
            className="px-2.5 py-1.5 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            title="Copy Full Transcript"
          >
            {copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
            <span>{copied ? 'Copied' : 'Copy All'}</span>
          </button>
        )}
      </div>

      {/* Segments Stream */}
      <div ref={containerRef} className="space-y-2 max-h-[65vh] overflow-y-auto pr-1">
        {filteredSegments.length === 0 ? (
          <div className="p-8 text-center space-y-2 border border-dashed border-slate-800 rounded-2xl">
            <Subtitles size={24} className="mx-auto text-slate-600" />
            <p className="text-xs text-slate-400">No transcript segments available.</p>
            <p className="text-[11px] text-slate-500">
              When YouTube or video captions are imported, synchronized lines will appear here.
            </p>
          </div>
        ) : (
          filteredSegments.map((seg, idx) => {
            const isActive =
              currentTime >= seg.startTime && (seg.endTime ? currentTime <= seg.endTime : true);

            return (
              <div
                key={seg.id || idx}
                ref={isActive ? activeLineRef : undefined}
                onClick={() => onSeek(seg.startTime)}
                className={`p-3 rounded-2xl border transition-all cursor-pointer flex gap-3 ${
                  isActive
                    ? 'border-orange-500/60 bg-orange-500/10 text-orange-200 shadow-md'
                    : 'border-slate-800/80 bg-slate-900/40 hover:bg-slate-800 hover:border-slate-700 text-slate-300'
                }`}
              >
                <div className="shrink-0 pt-0.5">
                  <span
                    className={`font-mono text-[11px] font-bold px-2 py-0.5 rounded-md ${
                      isActive
                        ? 'bg-orange-500 text-white'
                        : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {formatTime(seg.startTime)}
                  </span>
                </div>

                <p className="flex-1 text-xs sm:text-sm leading-relaxed">{seg.text}</p>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
