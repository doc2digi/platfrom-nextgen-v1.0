import React, { useState } from 'react';
import type { VideoNote } from '../../../../../../../packages/domain/src/project/types';
import { formatTime, generateId } from '../../../../../../../packages/domain/src/shared/helpers';
import { FileText, Plus, Trash2, Copy, Check, Search, Clock } from 'lucide-react';

interface NotesPanelProps {
  notes: VideoNote[];
  currentTime: number;
  onSeek: (time: number) => void;
  onAddNote: (note: VideoNote) => void;
  onDeleteNote: (id: string) => void;
  mode: 'editor' | 'learner';
  videoTitle?: string;
}

export const NotesPanel: React.FC<NotesPanelProps> = ({
  notes = [],
  currentTime,
  onSeek,
  onAddNote,
  onDeleteNote,
  mode,
  videoTitle = 'Lesson Notes',
}) => {
  const [newNoteText, setNewNoteText] = useState('');
  const [selectedTag, setSelectedTag] = useState<'concept' | 'question' | 'important' | 'summary'>('important');
  const [selectedColor, setSelectedColor] = useState<'yellow' | 'blue' | 'green' | 'purple'>('yellow');
  const [searchQuery, setSearchQuery] = useState('');
  const [copied, setCopied] = useState(false);

  const handleCreateNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNoteText.trim()) return;

    const note: VideoNote = {
      id: generateId('note'),
      timestamp: Math.round(currentTime),
      text: newNoteText.trim(),
      tag: selectedTag,
      color: selectedColor,
      createdAt: Date.now(),
    };

    onAddNote(note);
    setNewNoteText('');
  };

  const filteredNotes = notes.filter((n) =>
    searchQuery ? n.text.toLowerCase().includes(searchQuery.toLowerCase()) || n.tag?.includes(searchQuery.toLowerCase()) : true,
  );

  const handleCopyMarkdown = () => {
    const md = [
      `# Notes for ${videoTitle}`,
      '',
      ...notes.map((n) => `- **[${formatTime(n.timestamp)}]** (${n.tag || 'general'}): ${n.text}`),
    ].join('\n');

    navigator.clipboard.writeText(md);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const getTagBadgeStyle = (tag?: string) => {
    switch (tag) {
      case 'important':
        return 'bg-red-500/15 text-red-400 border-red-500/30';
      case 'concept':
        return 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30';
      case 'question':
        return 'bg-amber-500/15 text-amber-400 border-amber-500/30';
      case 'summary':
        return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
      default:
        return 'bg-slate-700/60 text-slate-300 border-slate-600';
    }
  };

  return (
    <div className="space-y-4 p-4 text-slate-100 text-xs sm:text-sm animate-fadeIn">
      {/* Search & Export Toolbar */}
      <div className="flex items-center justify-between gap-2">
        <div className="relative flex-1">
          <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search notes..."
            className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-800/80 border border-slate-700/80 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-orange-500"
          />
        </div>

        {notes.length > 0 && (
          <button
            type="button"
            onClick={handleCopyMarkdown}
            className="px-2.5 py-1.5 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
            title="Copy as Markdown"
          >
            {copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
            <span>{copied ? 'Copied' : 'Export'}</span>
          </button>
        )}
      </div>

      {/* Add New Note Box */}
      <form onSubmit={handleCreateNote} className="p-3.5 rounded-2xl bg-slate-800/60 border border-slate-700/60 space-y-2.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-bold text-slate-300 flex items-center gap-1.5">
            <Clock size={13} className="text-orange-400" />
            <span>Note at <span className="font-mono text-orange-400">{formatTime(currentTime)}</span></span>
          </span>

          {/* Tag Selector */}
          <div className="flex items-center gap-1">
            {(['important', 'concept', 'question', 'summary'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setSelectedTag(t)}
                className={`px-2 py-0.5 rounded-full text-[10px] capitalize font-semibold border transition-all cursor-pointer ${
                  selectedTag === t
                    ? 'border-orange-500 bg-orange-500/20 text-orange-300'
                    : 'border-slate-700 bg-slate-900/60 text-slate-400 hover:text-slate-200'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <textarea
          rows={2}
          value={newNoteText}
          onChange={(e) => setNewNoteText(e.target.value)}
          placeholder="Jot down a key insight, question, or study reminder..."
          className="w-full p-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-orange-500"
        />

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={!newNoteText.trim()}
            className="px-3 py-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white font-bold text-xs flex items-center gap-1 cursor-pointer transition-all shadow-sm"
          >
            <Plus size={13} />
            <span>Save Note</span>
          </button>
        </div>
      </form>

      {/* Notes List */}
      <div className="space-y-2.5">
        {filteredNotes.length === 0 ? (
          <div className="p-8 text-center space-y-2 border border-dashed border-slate-800 rounded-2xl">
            <FileText size={24} className="mx-auto text-slate-600" />
            <p className="text-xs text-slate-400">No notes found.</p>
            <p className="text-[11px] text-slate-500">
              Add timestamped study notes while watching or editing the video.
            </p>
          </div>
        ) : (
          filteredNotes.map((note) => (
            <div
              key={note.id}
              className="p-3.5 rounded-2xl border border-slate-800 bg-slate-900/70 hover:border-slate-700 transition-all space-y-2 group"
            >
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => onSeek(note.timestamp)}
                  className="font-mono text-xs font-bold text-orange-400 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Clock size={12} />
                  <span>{formatTime(note.timestamp)}</span>
                </button>

                <div className="flex items-center gap-2">
                  {note.tag && (
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold border uppercase tracking-wider ${getTagBadgeStyle(
                        note.tag,
                      )}`}
                    >
                      {note.tag}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => onDeleteNote(note.id)}
                    className="text-slate-500 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-opacity p-1"
                    title="Delete note"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>

              <p className="text-slate-200 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap">
                {note.text}
              </p>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
