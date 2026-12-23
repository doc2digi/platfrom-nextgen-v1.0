import React, { useState } from 'react';
import type { Bookmark } from '../../../../../../../packages/domain/src/project/types';
import { formatTime } from '../../../../../../../packages/domain/src/shared/helpers';
import { Bookmark as BookmarkIcon, Plus, Trash2, Edit2, Check } from 'lucide-react';

interface ChaptersPanelProps {
  bookmarks: Bookmark[];
  currentTime: number;
  duration: number;
  onSeek: (time: number) => void;
  onAddBookmark: (label: string, timestamp: number) => void;
  onUpdateBookmark: (bookmark: Bookmark) => void;
  onDeleteBookmark: (id: string) => void;
  mode: 'editor' | 'learner';
}

export const ChaptersPanel: React.FC<ChaptersPanelProps> = ({
  bookmarks = [],
  currentTime,
  duration,
  onSeek,
  onAddBookmark,
  onUpdateBookmark,
  onDeleteBookmark,
  mode,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState('');
  const [newChapterLabel, setNewChapterLabel] = useState('');

  const sorted = [...bookmarks].sort((a, b) => a.timestamp - b.timestamp);

  const handleCreateInline = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChapterLabel.trim()) return;
    onAddBookmark(newChapterLabel.trim(), Math.round(currentTime));
    setNewChapterLabel('');
  };

  const handleSaveEdit = (bm: Bookmark) => {
    if (!editingLabel.trim()) return;
    onUpdateBookmark({ ...bm, label: editingLabel.trim() });
    setEditingId(null);
  };

  return (
    <div className="space-y-4 p-4 text-slate-100 text-xs sm:text-sm animate-fadeIn">
      {/* Header Info & Inline Add */}
      {mode === 'editor' && (
        <form onSubmit={handleCreateInline} className="space-y-2 p-3 rounded-2xl bg-slate-800/60 border border-slate-700/60">
          <div className="flex items-center justify-between text-xs font-bold text-slate-300">
            <span className="flex items-center gap-1.5 text-cyan-400">
              <BookmarkIcon size={14} />
              <span>Add Chapter Marker</span>
            </span>
            <span className="font-mono text-[11px] text-slate-400">At {formatTime(currentTime)}</span>
          </div>

          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={newChapterLabel}
              onChange={(e) => setNewChapterLabel(e.target.value)}
              placeholder="e.g. Chapter 2: Core Architecture"
              className="flex-1 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
            />
            <button
              type="submit"
              disabled={!newChapterLabel.trim()}
              className="px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white font-bold text-xs flex items-center gap-1 cursor-pointer"
            >
              <Plus size={13} />
              <span>Add</span>
            </button>
          </div>
        </form>
      )}

      {/* Chapters List */}
      <div className="space-y-2">
        {sorted.length === 0 ? (
          <div className="p-8 text-center space-y-2 border border-dashed border-slate-800 rounded-2xl">
            <BookmarkIcon size={24} className="mx-auto text-slate-600" />
            <p className="text-xs text-slate-400">No chapters configured yet.</p>
            {mode === 'editor' && (
              <p className="text-[11px] text-slate-500">
                Pause video and add chapter bookmarks to structure your lesson navigation.
              </p>
            )}
          </div>
        ) : (
          sorted.map((bm, index) => {
            const isCurrent =
              currentTime >= bm.timestamp &&
              (index === sorted.length - 1 || currentTime < sorted[index + 1].timestamp);

            return (
              <div
                key={bm.id}
                className={`p-3 rounded-2xl border transition-all flex items-center justify-between gap-3 cursor-pointer ${
                  isCurrent
                    ? 'border-cyan-500/60 bg-cyan-950/30 text-cyan-200 shadow-md'
                    : 'border-slate-800/80 bg-slate-900/60 hover:bg-slate-800 hover:border-slate-700 text-slate-300'
                }`}
                onClick={() => onSeek(bm.timestamp)}
              >
                {editingId === bm.id ? (
                  <div className="flex items-center gap-2 flex-1" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="text"
                      autoFocus
                      value={editingLabel}
                      onChange={(e) => setEditingLabel(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleSaveEdit(bm)}
                      className="flex-1 px-2.5 py-1 rounded-lg bg-slate-800 border border-cyan-500 text-xs text-slate-100 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveEdit(bm)}
                      className="p-1 rounded-md bg-cyan-600 text-white"
                    >
                      <Check size={13} />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span className="w-5 h-5 rounded-full bg-slate-800 text-cyan-400 font-bold text-[10px] flex items-center justify-center shrink-0">
                      {index + 1}
                    </span>
                    <span className="font-semibold text-xs sm:text-sm truncate">{bm.label}</span>
                  </div>
                )}

                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono text-xs text-slate-400 bg-slate-800 px-2 py-0.5 rounded-md">
                    {formatTime(bm.timestamp)}
                  </span>

                  {mode === 'editor' && editingId !== bm.id && (
                    <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(bm.id);
                          setEditingLabel(bm.label);
                        }}
                        className="p-1 text-slate-400 hover:text-slate-200"
                        title="Edit chapter label"
                      >
                        <Edit2 size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteBookmark(bm.id)}
                        className="p-1 text-slate-400 hover:text-red-400"
                        title="Delete chapter"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
