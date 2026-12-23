import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { AlertCircle, Link2, Save, X } from 'lucide-react';
import type { InteractiveVideoProject } from '../../../../../../../packages/domain/src/project/types';

export type LessonDetailsValues = {
  title: string;
  description: string;
  longDescription: string;
  videoUrl: string;
};

type LessonDetailsDialogProps = {
  project: InteractiveVideoProject;
  onClose: () => void;
  onSave: (values: LessonDetailsValues) => void;
};

function isValidReplacementUrl(value: string) {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

export function LessonDetailsDialog({ project, onClose, onSave }: LessonDetailsDialogProps) {
  const [values, setValues] = useState<LessonDetailsValues>({
    title: project.title,
    description: project.description || '',
    longDescription: project.longDescription || '',
    videoUrl: project.videoUrl,
  });
  const [attemptedSave, setAttemptedSave] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const sourceChanged = values.videoUrl.trim() !== project.videoUrl.trim();
  const titleValid = values.title.trim().length >= 2;
  const sourceValid = values.videoUrl.trim().length > 0 && (!sourceChanged || isValidReplacementUrl(values.videoUrl.trim()));

  useEffect(() => {
    titleRef.current?.focus();
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onEscape);
    return () => document.removeEventListener('keydown', onEscape);
  }, [onClose]);

  const save = (event: FormEvent) => {
    event.preventDefault();
    setAttemptedSave(true);
    if (!titleValid || !sourceValid) return;
    onSave({
      title: values.title.trim(),
      description: values.description.trim(),
      longDescription: values.longDescription.trim(),
      videoUrl: values.videoUrl.trim(),
    });
  };

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center overflow-y-auto bg-[#122019]/60 p-3 backdrop-blur-sm sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="lesson-details-title" className="w-full max-w-2xl rounded-2xl bg-white p-5 text-[#25332b] shadow-2xl sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <div><span className="text-[10px] font-black uppercase tracking-[.15em] text-[#d66c36]">Lesson setup</span><h2 id="lesson-details-title" className="mt-1 text-xl font-extrabold tracking-tight sm:text-2xl">Edit lesson details</h2><p className="mt-1 text-xs leading-5 text-[#78847b]">Update what learners see and the video used by this lesson.</p></div>
          <button type="button" onClick={onClose} aria-label="Close lesson details" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-[#e3e9e0] text-[#718077] hover:bg-[#f5f8f3]"><X size={17} /></button>
        </div>

        <form onSubmit={save} noValidate className="mt-5 space-y-4">
          <label className="block" htmlFor="lesson-edit-title"><span className="mb-1.5 block text-xs font-extrabold">Lesson title <span className="font-medium text-[#89968c]">· Required</span></span><input ref={titleRef} id="lesson-edit-title" value={values.title} maxLength={120} onChange={(event) => setValues((current) => ({ ...current, title: event.target.value }))} className="w-full rounded-xl border border-[#dce5da] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#80aa85] focus:ring-2 focus:ring-[#80aa85]/15" /></label>
          {attemptedSave && !titleValid && <p role="alert" className="flex items-center gap-1.5 text-xs font-semibold text-[#bb573b]"><AlertCircle size={14} /> Add a title with at least two characters.</p>}

          <label className="block" htmlFor="lesson-edit-short-description"><span className="mb-1.5 block text-xs font-extrabold">Short description</span><textarea id="lesson-edit-short-description" value={values.description} maxLength={500} rows={2} onChange={(event) => setValues((current) => ({ ...current, description: event.target.value }))} placeholder="A quick summary for lesson cards and sharing" className="w-full resize-y rounded-xl border border-[#dce5da] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#80aa85] focus:ring-2 focus:ring-[#80aa85]/15" /></label>
          <label className="block" htmlFor="lesson-edit-long-description"><span className="mb-1.5 block text-xs font-extrabold">Long description</span><textarea id="lesson-edit-long-description" value={values.longDescription} maxLength={2000} rows={5} onChange={(event) => setValues((current) => ({ ...current, longDescription: event.target.value }))} placeholder="Explain the lesson goals, audience, and what learners will take away" className="w-full resize-y rounded-xl border border-[#dce5da] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#80aa85] focus:ring-2 focus:ring-[#80aa85]/15" /></label>

          <div className="rounded-xl border border-[#e4eae2] bg-[#f8faf7] p-3.5">
            <label htmlFor="lesson-edit-video-url" className="mb-1.5 flex items-center gap-1.5 text-xs font-extrabold"><Link2 size={14} /> Video source URL</label>
            <input id="lesson-edit-video-url" type="url" value={values.videoUrl} onChange={(event) => setValues((current) => ({ ...current, videoUrl: event.target.value }))} className="w-full rounded-lg border border-[#dce5da] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#80aa85] focus:ring-2 focus:ring-[#80aa85]/15" />
            <p className="mt-1.5 text-[11px] leading-4 text-[#849087]">Use a YouTube link or a direct HTTPS video URL.</p>
            {attemptedSave && !sourceValid && <p role="alert" className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-[#bb573b]"><AlertCircle size={14} /> Enter a valid HTTPS video URL.</p>}
            {sourceChanged && sourceValid && <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-4 text-[#9a6835]"><AlertCircle size={14} className="shrink-0" /> Changing the video resets its duration. Review existing checkpoints and chapters against the new video.</p>}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#edf0ea] pt-4"><button type="button" onClick={onClose} className="min-h-10 rounded-xl border border-[#dce5da] px-4 text-xs font-bold text-[#5b6c60] hover:bg-[#f6f8f4]">Cancel</button><button type="submit" className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#fc7303] px-4 text-xs font-extrabold text-white hover:bg-[#e36300]"><Save size={15} /> Save details</button></div>
        </form>
      </section>
    </div>
  );
}
