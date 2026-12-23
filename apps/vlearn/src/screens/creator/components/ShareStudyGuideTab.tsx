import React from 'react';
import { Printer, FileText, CheckSquare, BookOpen } from 'lucide-react';
import type { InteractiveVideoProject, MultipleChoiceInteraction } from '../../../../../../packages/domain/src/project/types';
import { formatTime } from '../../../../../../packages/domain/src/shared/helpers';

type ShareStudyGuideTabProps = {
  project: InteractiveVideoProject;
};

export function ShareStudyGuideTab({ project }: ShareStudyGuideTabProps) {
  const handlePrint = () => {
    window.print();
  };

  const checkpoints = project.interactions || [];
  const chapters = project.bookmarks || [];
  const notes = project.notes || [];

  return (
    <div className="space-y-6">
      {/* Action Header Card */}
      <div
        className="p-4 sm:p-6 rounded-2xl border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
        style={{
          background: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div>
          <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
            Printable Study Guide & Quiz Handout
          </h3>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            Generate a clean, print-ready document with all interactive checkpoint questions, chapters, and key study notes.
          </p>
        </div>

        <button
          type="button"
          className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-md shadow-orange-500/20 transition-all cursor-pointer whitespace-nowrap"
          onClick={handlePrint}
        >
          <Printer size={15} />
          <span>Print / Save as PDF</span>
        </button>
      </div>

      {/* Printable Sheet Preview */}
      <div
        className="p-6 sm:p-8 rounded-2xl border bg-white text-slate-900 shadow-xl space-y-6 print:m-0 print:p-0 print:border-none print:shadow-none print:bg-transparent"
        style={{ fontFamily: 'system-ui, -apple-system, sans-serif' }}
      >
        {/* Document Header */}
        <div className="border-b border-slate-200 pb-4 flex items-start justify-between">
          <div>
            <span className="text-[11px] font-bold tracking-wider uppercase text-orange-600">
              Interactive Lesson Worksheet
            </span>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 mt-1">
              {project.title}
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Duration: {formatTime(project.duration)} • Checkpoints: {checkpoints.length} • Chapters: {chapters.length}
            </p>
          </div>
          <div className="text-right text-xs text-slate-400">
            <p>Student Name: _______________________</p>
            <p className="mt-2">Date: ______________</p>
          </div>
        </div>

        {/* Chapters Section */}
        {chapters.length > 0 && (
          <div className="space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
              <BookOpen size={14} className="text-orange-500" />
              <span>Lesson Chapters & Outline</span>
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-700">
              {chapters.map((ch, idx) => (
                <div key={ch.id || idx} className="p-2 rounded-lg bg-slate-50 border border-slate-100 flex items-center justify-between">
                  <span className="font-semibold">{idx + 1}. {ch.label}</span>
                  <span className="font-mono text-[11px] text-slate-400">{formatTime(ch.timestamp)}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Checkpoint Questions Section */}
        <div className="space-y-4 pt-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
            <CheckSquare size={14} className="text-orange-500" />
            <span>Interactive Quiz Checkpoints</span>
          </h2>

          {checkpoints.length === 0 ? (
            <p className="text-xs text-slate-500 italic">No checkpoint questions added yet.</p>
          ) : (
            <div className="space-y-4">
              {checkpoints.map((interaction, idx) => {
                const questionText = 'question' in interaction ? interaction.question : interaction.title;
                const options = 'options' in interaction ? (interaction as MultipleChoiceInteraction).options : [];

                return (
                  <div key={interaction.id || idx} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <strong className="text-slate-900 font-bold">
                        Q{idx + 1}. {questionText}
                      </strong>
                      <span className="font-mono text-[11px] text-orange-600 bg-orange-50 px-2 py-0.5 rounded font-semibold">
                        {formatTime(interaction.timestamp)}
                      </span>
                    </div>

                    {/* Options */}
                    {options && options.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1 text-slate-700">
                        {options.map((opt, oIdx) => (
                          <div key={opt.id || oIdx} className="flex items-center gap-2">
                            <span className="w-4 h-4 rounded-full border border-slate-300 flex items-center justify-center text-[10px] text-slate-500 font-bold shrink-0">
                              {String.fromCharCode(65 + oIdx)}
                            </span>
                            <span>{opt.text}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Key Study Notes Section */}
        {notes.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-slate-200">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
              <FileText size={14} className="text-orange-500" />
              <span>Key Concept Notes</span>
            </h2>
            <div className="space-y-1.5 text-xs text-slate-700">
              {notes.map((note, nIdx) => (
                <div key={note.id || nIdx} className="p-2 rounded bg-slate-50 border border-slate-100 flex items-start gap-2">
                  <span className="font-mono text-[11px] text-slate-400 shrink-0">{formatTime(note.timestamp)}</span>
                  <span>{note.text}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
