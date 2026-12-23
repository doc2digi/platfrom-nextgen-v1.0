import { aiAppCheckHeaders } from '../../../../../../../packages/infrastructure/src/client/aiAppCheck';
import React, { useState, useEffect, useRef } from 'react';
import { Volume2, Loader2, Pause, Sparkles } from 'lucide-react';
import { useAuth } from '../../../../../../../packages/legacy-shared/src/app/providers/AuthProvider';

interface VoicePlayerBarProps {
  text: string;
  compact?: boolean;
}

export const VoicePlayerBar: React.FC<VoicePlayerBarProps> = ({ text, compact = false }) => {
  const { user, credits, deductCredits } = useAuth();
  const [selectedVoice, setSelectedVoice] = useState('Kore');
  const [activePlayback, setActivePlayback] = useState<'none' | 'web' | 'google'>('none');
  const [isLoadingGoogle, setIsLoadingGoogle] = useState(false);
  const [googleAudioUrl, setGoogleAudioUrl] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>('');

  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Stop playback when text changes or component unmounts
  useEffect(() => {
    stopAllPlayback();
    setGoogleAudioUrl(null);
    return () => {
      stopAllPlayback();
    };
  }, [text]);

  const stopAllPlayback = () => {
    // Stop Web Speech Synthesis
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    // Stop HTML Audio Element
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setActivePlayback('none');
    setStatusMessage('');
  };

  // Strip markdown and clean text for speech engine
  const getCleanText = () => {
    return text
      .replace(/[*#_`~]/g, '')
      .replace(/\[.*?\]\(.*?\)/g, '')
      .replace(/\n+/g, ' ')
      .trim();
  };

  // 1. Web Speech Synthesis (Instant Browser Voice)
  const handleToggleWebVoice = () => {
    if (activePlayback === 'web') {
      stopAllPlayback();
      return;
    }

    stopAllPlayback();

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setStatusMessage('Web Speech is not supported in this browser.');
      return;
    }

    const clean = getCleanText();
    if (!clean) return;

    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.rate = 1.0;
    utterance.pitch = 1.0;

    utterance.onstart = () => {
      setActivePlayback('web');
      setStatusMessage('Playing browser speech...');
    };

    utterance.onend = () => {
      setActivePlayback('none');
      setStatusMessage('');
    };

    utterance.onerror = (e) => {
      console.warn('Web Speech synthesis error:', e);
      setActivePlayback('none');
      setStatusMessage('Web speech stopped.');
    };

    window.speechSynthesis.speak(utterance);
  };

  // 2. Google AI Gemini Cloud TTS
  const handleToggleGoogleVoice = async () => {
    if (activePlayback === 'google' && audioRef.current) {
      stopAllPlayback();
      return;
    }

    stopAllPlayback();

    if (googleAudioUrl) {
      if (!audioRef.current) {
        audioRef.current = new Audio(googleAudioUrl);
      } else {
        audioRef.current.src = googleAudioUrl;
      }

      audioRef.current.onplay = () => {
        setActivePlayback('google');
        setStatusMessage(`Playing AI Voice (${selectedVoice})...`);
      };

      audioRef.current.onended = () => {
        setActivePlayback('none');
        setStatusMessage('');
      };

      audioRef.current.onerror = () => {
        setActivePlayback('none');
        setStatusMessage('Error playing audio stream.');
      };

      audioRef.current.play();
      return;
    }

    const clean = getCleanText();
    if (!clean) return;

    setIsLoadingGoogle(true);
    setStatusMessage('Synthesizing voice with Google Gemini...');

    try {
      let token = '';
      if (user) {
        token = await user.getIdToken();
      }

      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json', ...(await aiAppCheckHeaders()),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          text: clean,
          voice: selectedVoice,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'Failed to synthesize voice');
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      setGoogleAudioUrl(url);

      if (!audioRef.current) {
        audioRef.current = new Audio(url);
      } else {
        audioRef.current.src = url;
      }

      audioRef.current.onplay = () => {
        setActivePlayback('google');
        setStatusMessage(`Playing Google AI Voice (${selectedVoice})...`);
      };

      audioRef.current.onended = () => {
        setActivePlayback('none');
        setStatusMessage('');
      };

      audioRef.current.play();
    } catch (err: any) {
      console.error('TTS error:', err);
      setStatusMessage('Voice generation failed: ' + (err.message || 'Server error'));
      // Fallback to Web Speech
      handleToggleWebVoice();
    } finally {
      setIsLoadingGoogle(false);
    }
  };

  return (
    <div className={`flex flex-wrap items-center gap-2 p-2.5 rounded-xl border border-slate-700/60 bg-slate-800/60 text-xs ${compact ? 'text-[11px]' : ''}`}>
      {/* Play/Pause Web Speech Button */}
      <button
        type="button"
        onClick={handleToggleWebVoice}
        className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
          activePlayback === 'web'
            ? 'bg-amber-500 text-white shadow-md'
            : 'bg-slate-700/80 hover:bg-slate-700 text-slate-200 hover:text-white'
        }`}
        title="Play answer using built-in web speech synthesizer"
      >
        {activePlayback === 'web' ? <Pause size={13} /> : <Volume2 size={13} />}
        <span>{activePlayback === 'web' ? 'Pause Voice' : 'Read Aloud'}</span>
      </button>

      {/* Google AI Cloud TTS */}
      <div className="flex items-center gap-1.5 border-l border-slate-700/80 pl-2">
        <select
          value={selectedVoice}
          onChange={(e) => {
            stopAllPlayback();
            setGoogleAudioUrl(null);
            setSelectedVoice(e.target.value);
          }}
          disabled={isLoadingGoogle || activePlayback === 'google'}
          className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-slate-300 text-xs focus:outline-none focus:border-indigo-500"
        >
          <option value="Kore">Kore (Clear Studio)</option>
          <option value="Puck">Puck (Upbeat Natural)</option>
          <option value="Fenrir">Fenrir (Authoritative)</option>
          <option value="Aoede">Aoede (Warm Academic)</option>
        </select>

        <button
          type="button"
          onClick={handleToggleGoogleVoice}
          disabled={isLoadingGoogle}
          className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
            activePlayback === 'google'
              ? 'bg-indigo-600 text-white shadow-md'
              : 'bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 border border-indigo-500/30'
          }`}
          title="Synthesize high-fidelity voice with Google Gemini Cloud"
        >
          {isLoadingGoogle ? (
            <Loader2 size={13} className="animate-spin text-indigo-300" />
          ) : activePlayback === 'google' ? (
            <Pause size={13} />
          ) : (
            <Sparkles size={13} className="text-indigo-400" />
          )}
          <span>{activePlayback === 'google' ? 'Stop AI Voice' : 'Google AI TTS'}</span>
        </button>
      </div>

      {statusMessage && (
        <span className="text-[11px] text-slate-400 italic ml-auto truncate max-w-[200px]">
          {statusMessage}
        </span>
      )}
    </div>
  );
};
