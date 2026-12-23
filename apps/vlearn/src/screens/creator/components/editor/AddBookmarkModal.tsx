import React, { useState, useEffect } from 'react';
import { formatTime } from '../../../../../../../packages/domain/src/shared/helpers';
import { Bookmark, X, Plus, Sparkles, Tag } from 'lucide-react';

interface AddBookmarkModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddBookmark: (label: string, timestamp: number) => void;
  currentTime: number;
}

const PRESET_CHAPTER_NAMES = [
  'Introduction & Overview',
  'Key Concept & Theory',
  'Demonstration / Example',
  'Important Formula / Definition',
  'Knowledge Check / Quiz',
  'Summary & Key Takeaways',
];

export const AddBookmarkModal: React.FC<AddBookmarkModalProps> = ({
  isOpen,
  onClose,
  onAddBookmark,
  currentTime,
}) => {
  const [label, setLabel] = useState('');

  useEffect(() => {
    if (isOpen) {
      setLabel('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim()) return;
    onAddBookmark(label.trim(), Math.round(currentTime));
    onClose();
  };

  const handleSelectPreset = (preset: string) => {
    onAddBookmark(preset, Math.round(currentTime));
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-fadeIn">
      <div className="bg-white border border-[#EBEBEB] rounded-3xl max-w-md w-full overflow-hidden shadow-2xl animate-in zoom-in-95 duration-150 text-[#101010]">
        {/* Header */}
        <div className="p-4 bg-[#F5F5F5] border-b border-[#EBEBEB] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-[#fff0e5] text-[#fc7303] rounded-xl border border-[#fc7303]/20">
              <Bookmark size={18} />
            </div>
            <div>
              <h3 className="font-bold text-sm text-[#101010]">Add Chapter Bookmark</h3>
              <p className="text-xs text-[#5A606A] font-mono">
                Timestamp: <span className="text-[#fc7303] font-bold">{formatTime(currentTime)}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-[#5A606A] hover:text-[#101010] hover:bg-[#EAEAEA] transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-bold text-[#101010] mb-1.5 flex items-center gap-1">
              <Tag size={13} className="text-[#fc7303]" />
              <span>Chapter Title / Marker Label</span>
            </label>
            <input
              type="text"
              autoFocus
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. Core Principle Explanation..."
              className="w-full bg-white border border-[#EBEBEB] rounded-xl px-3.5 py-2.5 text-xs text-[#101010] placeholder-[#8C93A0] focus:outline-none focus:border-[#fc7303] transition-all font-medium"
            />
          </div>

          {/* Quick Preset Buttons */}
          <div>
            <span className="block text-[11px] font-semibold text-[#5A606A] mb-2 flex items-center gap-1">
              <Sparkles size={12} className="text-[#fc7303]" />
              <span>Or click a quick preset title:</span>
            </span>
            <div className="flex flex-wrap gap-1.5">
              {PRESET_CHAPTER_NAMES.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => handleSelectPreset(preset)}
                  className="text-left text-[11px] bg-[#F5F5F5] hover:bg-[#fff0e5] border border-[#EBEBEB] hover:border-[#fc7303]/50 text-[#101010] hover:text-[#fc7303] px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          {/* Actions */}
          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[#EBEBEB] bg-white hover:bg-[#EAEAEA] text-[#5A606A] text-xs font-bold transition-all cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!label.trim()}
              className="px-4 py-2 rounded-xl bg-[#fc7303] hover:bg-[#e36300] disabled:opacity-50 text-white text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={14} />
              <span>Save Bookmark</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
