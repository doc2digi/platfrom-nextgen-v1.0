import React, { useState, useRef } from 'react';
import { Download, Copy, Check, X, Sparkles } from 'lucide-react';
import { VLearnLogoMark, VLearnLogoBadge } from './Logo';

interface BrandAssetsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const BrandAssetsModal: React.FC<BrandAssetsModalProps> = ({ isOpen, onClose }) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  if (!isOpen) return null;

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const svgBadgeRaw = `<svg width="512" height="512" viewBox="0 0 512 512" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect width="512" height="512" rx="128" fill="#FC7303"/>
  <g transform="translate(96, 96) scale(10)">
    <path d="M5 6.5C5 5.67157 5.67157 5 6.5 5H10.8C11.3934 5 11.9366 5.35123 12.1812 5.89264L16 14.3333L19.8188 5.89264C20.0634 5.35123 20.6066 5 21.2 5H25.5C26.3284 5 27 5.67157 27 6.5C27 6.94273 26.8043 7.36015 26.4718 7.64307L17.7718 15.0381C16.7411 15.9142 15.2589 15.9142 14.2282 15.0381L5.52817 7.64307C5.19572 7.36015 5 6.94273 5 6.5Z" fill="#FFFFFF" opacity="0.35"/>
    <path d="M6 7L14.2 24.5C14.85 25.9 16.85 25.9 17.5 24.5L20.8 17.5L16 13.5L10.8 7H6Z" fill="#FFFFFF"/>
    <path d="M17.2 13.2L22.5 7.5C22.9 7.1 23.5 6.9 24.1 7.1L26.5 8C27.3 8.3 27.5 9.3 26.9 9.9L19.8 17.8L17.2 13.2Z" fill="#FFFFFF" opacity="0.9"/>
    <circle cx="23.5" cy="8.5" r="2.5" fill="#FFFFFF"/>
    <circle cx="23.5" cy="8.5" r="1.3" fill="#FC7303"/>
  </g>
</svg>`;

  const svgIconRaw = `<svg width="512" height="512" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
  <path d="M5 6.5C5 5.67157 5.67157 5 6.5 5H10.8C11.3934 5 11.9366 5.35123 12.1812 5.89264L16 14.3333L19.8188 5.89264C20.0634 5.35123 20.6066 5 21.2 5H25.5C26.3284 5 27 5.67157 27 6.5C27 6.94273 26.8043 7.36015 26.4718 7.64307L17.7718 15.0381C16.7411 15.9142 15.2589 15.9142 14.2282 15.0381L5.52817 7.64307C5.19572 7.36015 5 6.94273 5 6.5Z" fill="#FC7303" opacity="0.25"/>
  <path d="M6 7L14.2 24.5C14.85 25.9 16.85 25.9 17.5 24.5L20.8 17.5L16 13.5L10.8 7H6Z" fill="#FC7303"/>
  <path d="M17.2 13.2L22.5 7.5C22.9 7.1 23.5 6.9 24.1 7.1L26.5 8C27.3 8.3 27.5 9.3 26.9 9.9L19.8 17.8L17.2 13.2Z" fill="#FC7303" opacity="0.9"/>
  <circle cx="23.5" cy="8.5" r="2.5" fill="#101010"/>
  <circle cx="23.5" cy="8.5" r="1.2" fill="#FC7303"/>
</svg>`;

  const svgFullRaw = `<svg width="800" height="200" viewBox="0 0 800 200" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect x="20" y="20" width="160" height="160" rx="42" fill="#FC7303"/>
  <g transform="translate(50, 50) scale(3.125)">
    <path d="M5 6.5C5 5.67157 5.67157 5 6.5 5H10.8C11.3934 5 11.9366 5.35123 12.1812 5.89264L16 14.3333L19.8188 5.89264C20.0634 5.35123 20.6066 5 21.2 5H25.5C26.3284 5 27 5.67157 27 6.5C27 6.94273 26.8043 7.36015 26.4718 7.64307L17.7718 15.0381C16.7411 15.9142 15.2589 15.9142 14.2282 15.0381L5.52817 7.64307C5.19572 7.36015 5 6.94273 5 6.5Z" fill="#FFFFFF" opacity="0.35"/>
    <path d="M6 7L14.2 24.5C14.85 25.9 16.85 25.9 17.5 24.5L20.8 17.5L16 13.5L10.8 7H6Z" fill="#FFFFFF"/>
    <path d="M17.2 13.2L22.5 7.5C22.9 7.1 23.5 6.9 24.1 7.1L26.5 8C27.3 8.3 27.5 9.3 26.9 9.9L19.8 17.8L17.2 13.2Z" fill="#FFFFFF" opacity="0.9"/>
    <circle cx="23.5" cy="8.5" r="2.5" fill="#FFFFFF"/>
    <circle cx="23.5" cy="8.5" r="1.3" fill="#FC7303"/>
  </g>
  <text x="210" y="112" font-family="system-ui, -apple-system, sans-serif" font-size="76" font-weight="800" fill="#101010" letter-spacing="-2px">VLearn</text>
  <text x="500" y="112" font-family="system-ui, -apple-system, sans-serif" font-size="76" font-weight="400" fill="#5A606A" letter-spacing="-1px">Studio</text>
  <text x="215" y="152" font-family="system-ui, -apple-system, sans-serif" font-size="22" font-weight="600" fill="#FC7303" letter-spacing="3px">INTERACTIVE VIDEO ACCELERATION</text>
</svg>`;

  const downloadSvgFile = (svgString: string, filename: string) => {
    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const downloadPng = async (svgString: string, filename: string, width = 1024, height = 1024) => {
    setDownloading(filename);
    try {
      const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const img = new Image();

      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Failed to load SVG into Image'));
        img.src = url;
      });

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, width, height);
        const pngUrl = canvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.href = pngUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Error generating PNG:', err);
    } finally {
      setDownloading(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div
        className="bg-white dark:bg-[#151515] border border-black/10 dark:border-white/10 rounded-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto shadow-2xl text-[#101010] dark:text-white"
        role="dialog"
        aria-modal="true"
        aria-labelledby="brand-modal-title"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-black/8 dark:border-white/8 sticky top-0 bg-white/95 dark:bg-[#151515]/95 backdrop-blur-xs z-10">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#fc7303]/10 text-[#fc7303] flex items-center justify-center">
              <Sparkles size={18} />
            </div>
            <div>
              <h2 id="brand-modal-title" className="text-lg font-bold">
                VLearn Studio Brand Assets
              </h2>
              <p className="text-xs text-[#5a606a] dark:text-slate-400">
                Download logos in vector SVG, ultra high-res PNG, or copy code for slides, docs, & apps.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#5a606a] hover:text-[#101010] hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
            aria-label="Close brand assets"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content Cards */}
        <div className="p-6 space-y-6">
          {/* Grid of 3 variations */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Card 1: App Badge Icon */}
            <div className="border border-black/8 dark:border-white/8 rounded-xl p-5 bg-[#F5F5F5] dark:bg-[#1d1d1d] flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#fc7303]">Square App Icon</span>
                  <span className="text-[11px] font-mono text-[#5a606a] dark:text-slate-400">512 × 512</span>
                </div>
                <div className="flex items-center justify-center py-6 bg-white dark:bg-black/30 rounded-lg border border-black/5 dark:border-white/5 mb-4">
                  <VLearnLogoBadge size={80} iconSize={52} />
                </div>
                <p className="text-xs text-[#5a606a] dark:text-slate-400 mb-4">
                  Primary brand emblem tile in vibrant orange. Perfect for mobile icons, favicons, and social avatars.
                </p>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-black/5 dark:border-white/5">
                <button
                  type="button"
                  onClick={() => downloadPng(svgBadgeRaw, 'vlearn-logo-badge-1024.png', 1024, 1024)}
                  disabled={downloading === 'vlearn-logo-badge-1024.png'}
                  className="flex-1 py-2 px-3 bg-[#fc7303] hover:bg-[#e36300] text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Download size={13} />
                  PNG (1024px)
                </button>
                <button
                  type="button"
                  onClick={() => downloadSvgFile(svgBadgeRaw, 'vlearn-logo-badge.svg')}
                  className="py-2 px-3 bg-white dark:bg-white/10 hover:bg-black/5 dark:hover:bg-white/15 border border-black/10 dark:border-white/10 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Download size={13} />
                  SVG
                </button>
                <button
                  type="button"
                  onClick={() => copyToClipboard(svgBadgeRaw, 'badge')}
                  className="p-2 bg-white dark:bg-white/10 hover:bg-black/5 dark:hover:bg-white/15 border border-black/10 dark:border-white/10 rounded-lg transition-colors cursor-pointer"
                  title="Copy SVG Code"
                >
                  {copiedKey === 'badge' ? <Check size={14} className="text-green-500" /> : <Copy size={14} />}
                </button>
              </div>
            </div>

            {/* Card 2: Isolated Vector Mark */}
            <div className="border border-black/8 dark:border-white/8 rounded-xl p-5 bg-[#F5F5F5] dark:bg-[#1d1d1d] flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#fc7303]">Isolated Vector Mark</span>
                  <span className="text-[11px] font-mono text-[#5a606a] dark:text-slate-400">Transparent</span>
                </div>
                <div className="flex items-center justify-center py-6 bg-white dark:bg-black/30 rounded-lg border border-black/5 dark:border-white/5 mb-4">
                  <VLearnLogoMark size={70} color="#fc7303" />
                </div>
                <p className="text-xs text-[#5a606a] dark:text-slate-400 mb-4">
                  Standalone faceted V mark with interactive acceleration node. Transparent background for custom layouts.
                </p>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-black/5 dark:border-white/5">
                <button
                  type="button"
                  onClick={() => downloadPng(svgIconRaw, 'vlearn-logo-icon-1024.png', 1024, 1024)}
                  disabled={downloading === 'vlearn-logo-icon-1024.png'}
                  className="flex-1 py-2 px-3 bg-[#fc7303] hover:bg-[#e36300] text-white text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Download size={13} />
                  PNG (1024px)
                </button>
                <button
                  type="button"
                  onClick={() => downloadSvgFile(svgIconRaw, 'vlearn-logo-icon.svg')}
                  className="py-2 px-3 bg-white dark:bg-white/10 hover:bg-black/5 dark:hover:bg-white/15 border border-black/10 dark:border-white/10 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Download size={13} />
                  SVG
                </button>
                <button
                  type="button"
                  onClick={() => copyToClipboard(svgIconRaw, 'icon')}
                  className="p-2 bg-white dark:bg-white/10 hover:bg-black/5 dark:hover:bg-white/15 border border-black/10 dark:border-white/10 rounded-lg transition-colors cursor-pointer"
                  title="Copy SVG Code"
                >
                  {copiedKey === 'icon' ? <Check size={14} className="text-green-500" /> : <Copy size={14} />}
                </button>
              </div>
            </div>
          </div>

          {/* Full Lockup Banner Card */}
          <div className="border border-black/8 dark:border-white/8 rounded-xl p-5 bg-[#F5F5F5] dark:bg-[#1d1d1d]">
            <div className="flex items-center justify-between mb-4">
              <span className="text-xs font-bold uppercase tracking-wider text-[#fc7303]">Full Wordmark Lockup</span>
              <span className="text-[11px] font-mono text-[#5a606a] dark:text-slate-400">800 × 200</span>
            </div>

            <div className="flex items-center justify-center p-6 bg-white dark:bg-white rounded-lg border border-black/5 dark:border-white/5 mb-4 overflow-hidden">
              <div className="flex items-center gap-4">
                <VLearnLogoBadge size={54} iconSize={36} />
                <div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-black tracking-tight text-[#101010]">VLearn</span>
                    <span className="text-2xl font-normal text-[#5A606A]">Studio</span>
                  </div>
                  <span className="text-[9px] font-bold tracking-[0.25em] text-[#fc7303] uppercase">
                    Interactive Video Acceleration
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-black/5 dark:border-white/5">
              <span className="text-xs text-[#5a606a] dark:text-slate-400">
                Official presentation lockup for slide decks, press kits, and hero banners.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadPng(svgFullRaw, 'vlearn-full-lockup-1600.png', 1600, 400)}
                  disabled={downloading === 'vlearn-full-lockup-1600.png'}
                  className="py-2 px-3 bg-[#fc7303] hover:bg-[#e36300] text-white text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Download size={13} />
                  PNG (1600px)
                </button>
                <button
                  type="button"
                  onClick={() => downloadSvgFile(svgFullRaw, 'vlearn-full-lockup.svg')}
                  className="py-2 px-3 bg-white dark:bg-white/10 hover:bg-black/5 dark:hover:bg-white/15 border border-black/10 dark:border-white/10 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Download size={13} />
                  SVG
                </button>
                <button
                  type="button"
                  onClick={() => copyToClipboard(svgFullRaw, 'full')}
                  className="p-2 bg-white dark:bg-white/10 hover:bg-black/5 dark:hover:bg-white/15 border border-black/10 dark:border-white/10 rounded-lg transition-colors cursor-pointer"
                  title="Copy SVG Code"
                >
                  {copiedKey === 'full' ? <Check size={14} className="text-green-500" /> : <Copy size={14} />}
                </button>
              </div>
            </div>
          </div>

          {/* Color Specs */}
          <div className="p-4 rounded-xl bg-white dark:bg-[#1a1a1a] border border-black/8 dark:border-white/8 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-6 h-6 rounded-md bg-[#fc7303] shadow-xs" />
              <div>
                <span className="text-xs font-bold block">Brand Orange</span>
                <code className="text-[11px] text-[#fc7303] font-mono font-bold">#FC7303</code>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="w-6 h-6 rounded-md bg-[#101010] shadow-xs border border-white/20" />
              <div>
                <span className="text-xs font-bold block">Rich Charcoal</span>
                <code className="text-[11px] text-[#5a606a] dark:text-slate-400 font-mono font-bold">#101010</code>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="w-6 h-6 rounded-md bg-[#F5F5F5] shadow-xs border border-black/10" />
              <div>
                <span className="text-xs font-bold block">Light Surface</span>
                <code className="text-[11px] text-[#5a606a] dark:text-slate-400 font-mono font-bold">#F5F5F5</code>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="w-6 h-6 rounded-md bg-white shadow-xs border border-black/10" />
              <div>
                <span className="text-xs font-bold block">Pure White</span>
                <code className="text-[11px] text-[#5a606a] dark:text-slate-400 font-mono font-bold">#FFFFFF</code>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-black/8 dark:border-white/8 bg-[#FAFAFA] dark:bg-[#121212] flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="py-2 px-5 bg-black/5 dark:bg-white/10 hover:bg-black/10 dark:hover:bg-white/20 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
      <canvas ref={canvasRef} style={{ display: 'none' }} />
    </div>
  );
};
