import { resolveAIQASettings, type AIQASettings } from '../../../../../../../packages/domain/src/project/aiQA';
import { aiAppCheckHeaders } from '../../../../../../../packages/infrastructure/src/client/aiAppCheck';
import React, { useState, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import type { TranscriptSegment } from '../../../../../../../packages/domain/src/project/types';
import { formatTime } from '../../../../../../../packages/domain/src/shared/helpers';
import { VoicePlayerBar } from './VoicePlayerBar';
import { useAuth } from '../../../../../../../packages/legacy-shared/src/app/providers/AuthProvider';
import { Bot, Send, Loader2, X, Sparkles, PlayCircle } from 'lucide-react';

interface OnDemandAIQAModalProps {
  settings?: Partial<AIQASettings>;
  projectId?: string;
  deploymentId?: string;
  preparedPreview?: boolean;
  isOpen: boolean;
  inline?: boolean;
  onClose: () => void;
  onResumeVideo: () => void;
  currentTime: number;
  videoTitle: string;
  videoDescription: string;
  transcript?: TranscriptSegment[];
}

export const OnDemandAIQAModal: React.FC<OnDemandAIQAModalProps> = ({
  projectId,
  settings: savedSettings,
  deploymentId,
  preparedPreview = false,
  isOpen,
  inline = false,
  onClose,
  onResumeVideo,
  currentTime,
  videoTitle,
  videoDescription,
  transcript = [],
}) => {
  const { user } = useAuth();
  const settings = resolveAIQASettings(savedSettings);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  // Reset state when opening modal at a new timestamp
  useEffect(() => {
    if (isOpen) {
      setQuestion('');
      setAnswer('');
      setError('');
    }
  }, [isOpen, currentTime]);

  if (!isOpen) return null;

  const suggestedQuestions = settings.showSuggestedQuestions ? settings.suggestedQuestions : [];

  const handleAskAI = async (questionToAsk?: string) => {
    const q = questionToAsk || question;
    if (!q.trim() || isLoading || preparedPreview) return;

    setIsLoading(true);
    setError('');

    try {
      let token = '';
      if (user) token = await user.getIdToken();

      const res = await fetch('/api/ai-qa', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json', ...(await aiAppCheckHeaders()),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          projectId, deploymentId,
          question: q,
          currentTime,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate AI response');

      setAnswer(data.answer);
    } catch (err: any) {
      console.error('AI Q&A Error:', err);
      setError(err.message || 'Failed to get answer from AI tutor.');
    } finally {
      setIsLoading(false);
    }
  };

  if (preparedPreview) return <div role="dialog" aria-label="Tutor preview" className="relative mt-4 rounded-2xl border border-orange-200 bg-white p-5 text-slate-900">
    <button type="button" onClick={onClose} aria-label="Close tutor preview" className="float-right rounded-lg p-2"><X size={18} /></button>
    <p className="text-xs font-bold uppercase tracking-wider text-orange-600">Tutor preview</p>
    <h3 className="mt-2 font-bold">Explore the lesson with a little guidance</h3>
    <p className="mt-2 text-sm text-slate-600">This demo uses prepared lesson excerpts. Create an account to use live AI in your own lessons.</p>
    <div className="mt-4 space-y-3">{transcript.slice(0, 3).map((segment, index) => <details key={segment.id || index} className="rounded-xl bg-slate-50 p-3"><summary className="cursor-pointer text-sm font-semibold">What happens at {formatTime(segment.startTime)}?</summary><p className="mt-2 whitespace-pre-wrap text-sm">{segment.text.slice(0, 600)}</p></details>)}</div>
    <a href="/auth/register" className="mt-4 inline-flex rounded-xl bg-orange-600 px-4 py-2 text-sm font-bold text-white">Create your own lesson</a>
  </div>;

  return (
    <div className={inline ? "relative mt-4 w-full" : "fixed inset-0 z-[90] flex items-end justify-center bg-black/50 p-0 backdrop-blur-xs animate-fadeIn sm:items-center sm:p-6"}>
      <div className={`flex max-h-[88dvh] w-full ${inline ? "" : "max-w-xl"} flex-col overflow-hidden rounded-t-3xl border border-[#EBEBEB] bg-white text-[#101010] shadow-2xl animate-in zoom-in-95 duration-200 sm:max-h-[90vh] sm:rounded-3xl`}>
        {/* Header */}
        <div className="p-4 sm:p-5 bg-[#F5F5F5] border-b border-[#EBEBEB] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#fff0e5] border border-[#fc7303]/20 flex items-center justify-center text-[#fc7303]">
              <Bot size={22} />
            </div>
            <div>
              <h3 className="font-bold text-sm sm:text-base text-[#101010] flex items-center gap-1.5">
                <span>{settings.assistantName}</span>
                <Sparkles size={14} className="text-[#fc7303]" />
              </h3>
              <p className="text-xs text-[#5A606A] font-mono">
                Contextual Tutor at {formatTime(currentTime)}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close AI tutor"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#5A606A] hover:text-[#101010] hover:bg-[#EAEAEA] transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1 text-xs sm:text-sm">
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-600">{settings.welcomeMessage}</p>
          {/* Quick Suggested Prompts */}
          {suggestedQuestions.length > 0 && <div>
            <span className="block text-[11px] font-bold text-[#5A606A] uppercase tracking-wider mb-2">
              Suggested Questions
            </span>
            <div className="flex flex-wrap gap-1.5">
              {suggestedQuestions.map((sq, i) => (
                <button
                  key={i}
                  type="button"
                  disabled={isLoading}
                  onClick={() => {
                    setQuestion(sq);
                    handleAskAI(sq);
                  }}
                  className="px-3 py-1.5 rounded-xl border border-[#fc7303]/30 bg-[#fff0e5] hover:bg-[#fc7303]/15 text-[#fc7303] text-xs transition-all cursor-pointer text-left"
                >
                  {sq}
                </button>
              ))}
            </div>
          </div>}

          {/* Question Input */}
          <div className="flex items-center gap-2">
            <input
              type="text"
              aria-label="Question for AI tutor"
              maxLength={1500}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAskAI()}
              placeholder="Ask anything about the video content..."
              className="flex-1 px-4 py-2.5 rounded-xl bg-white border border-[#EBEBEB] text-xs text-[#101010] placeholder-[#8C93A0] focus:outline-none focus:border-[#fc7303]"
            />
            <button
              type="button"
              onClick={() => handleAskAI()}
              disabled={isLoading || !question.trim()}
              className="px-4 py-2.5 rounded-xl bg-[#fc7303] hover:bg-[#e36300] disabled:opacity-50 text-white font-bold text-xs flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
            >
              {isLoading ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
              <span>Ask Tutor</span>
            </button>
          </div>

          {/* Answer Card */}
          {answer && (
            <div className="p-4 rounded-2xl bg-[#fff0e5] border border-[#fc7303]/20 space-y-3">
              <div className="flex items-center gap-2 text-[#fc7303] font-bold text-xs">
                <Bot size={16} />
                <span>Ask AI Tutor · Lesson context only</span>
              </div>
              <div className="prose prose-xs text-[#101010] leading-relaxed max-w-none">
                <ReactMarkdown>{answer}</ReactMarkdown>
              </div>
              {settings.allowReadAloud && <VoicePlayerBar text={answer} />}
            </div>
          )}

          {error && <p className="text-xs text-red-500 font-semibold">{error}</p>}
        </div>

        {/* Footer Actions */}
        <div className="p-4 sm:p-5 border-t border-[#EBEBEB] bg-[#F5F5F5] flex items-center justify-between">
          <button
            type="button"
            aria-label="Close AI tutor"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-[#EBEBEB] bg-white hover:bg-[#EAEAEA] text-[#5A606A] text-xs font-bold transition-all cursor-pointer"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onResumeVideo();
            }}
            className="px-5 py-2 rounded-xl bg-[#fc7303] hover:bg-[#e36300] text-white text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
          >
            <PlayCircle size={15} />
            <span>Resume Video</span>
          </button>
        </div>
      </div>
    </div>
  );
};
