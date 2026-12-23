import { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';

interface InstallableBeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const DISMISS_KEY = 'vlearn-install-prompt-dismissed';

export function InstallPrompt() {
  const [installEvent, setInstallEvent] = useState<InstallableBeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (window.matchMedia('(display-mode: standalone)').matches || 'standalone' in navigator && (navigator as Navigator & { standalone?: boolean }).standalone) return;
    if (window.sessionStorage.getItem(DISMISS_KEY) === 'true') return;

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as InstallableBeforeInstallPromptEvent);
      setVisible(true);
    };
    const handleAppInstalled = () => {
      setInstallEvent(null);
      setVisible(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  if (!visible || !installEvent) return null;

  const install = async () => {
    await installEvent.prompt();
    const choice = await installEvent.userChoice;
    setInstallEvent(null);
    setVisible(false);
    if (choice.outcome === 'dismissed') window.sessionStorage.setItem(DISMISS_KEY, 'true');
  };

  const dismiss = () => {
    window.sessionStorage.setItem(DISMISS_KEY, 'true');
    setVisible(false);
  };

  return (
    <aside className="fixed inset-x-3 bottom-3 z-[100] mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-[#78c6b7]/30 bg-[#16211f] p-3 text-white shadow-2xl" aria-label="Install VLearn">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#fc7303] text-white"><Download size={18} /></div>
      <div className="min-w-0 flex-1"><p className="text-sm font-black">Install VLearn</p><p className="mt-0.5 text-xs text-white/60">Add VLearn to your home screen for faster access.</p></div>
      <button type="button" onClick={() => void install()} className="shrink-0 rounded-xl bg-[#fc7303] px-3 py-2 text-xs font-black text-white">Install</button>
      <button type="button" onClick={dismiss} className="shrink-0 rounded-lg p-1 text-white/50 hover:text-white" aria-label="Dismiss install prompt"><X size={16} /></button>
    </aside>
  );
}
