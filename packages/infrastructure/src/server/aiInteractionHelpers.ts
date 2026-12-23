import { validateStructuredInteraction } from '../../../domain/src/project/structuredInteractions';
import { generatedPracticeSettings } from './aiAdaptivePractice';
import { randomUUID } from "node:crypto";
import type { AnyInteraction, Bookmark, TranscriptSegment } from "../../../domain/src/project/types";
export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function cleanJsonResponse(text: string): string {
  return text.replace(/```json/gi, "").replace(/```/g, "").trim();
}

export function normalizeTranscript(input: unknown): TranscriptSegment[] {
  if (!Array.isArray(input)) return [];
  return input
    .map((seg: any, idx) => {
      const startTime = Number(seg?.startTime);
      const endTime = Number(seg?.endTime);
      const text = String(seg?.text || "").replace(/\s+/g, " ").trim();
      if (!Number.isFinite(startTime) || !text) return null;
      return {
        id: String(seg?.id || `seg-${idx + 1}`),
        startTime: Math.max(0, Math.round(startTime * 10) / 10),
        endTime: Number.isFinite(endTime) && endTime > startTime ? Math.round(endTime * 10) / 10 : Math.round((startTime + 5) * 10) / 10,
        text,
      };
    })
    .filter(Boolean) as TranscriptSegment[];
}

export function buildTranscriptContext(transcript: TranscriptSegment[], maxChars = 9000): string {
  let output = "";
  for (const seg of transcript) {
    const minutes = Math.floor(seg.startTime / 60);
    const seconds = Math.floor(seg.startTime % 60);
    const line = `[${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}] ${seg.text}\n`;
    if (output.length + line.length > maxChars) break;
    output += line;
  }
  return output.trim();
}

export function selectTranscriptContext(
  transcript: TranscriptSegment[],
  timestamp: number,
): TranscriptSegment[] {
  const sorted = transcript.slice().sort((a, b) => a.startTime - b.startTime);
  const nearby = sorted.filter(
    (segment) => segment.endTime >= timestamp - 30 && segment.startTime <= timestamp + 10,
  );
  if (nearby.length > 0) return nearby;

  return sorted
    .sort(
      (a, b) =>
        Math.abs(a.startTime - timestamp) - Math.abs(b.startTime - timestamp),
    )
    .slice(0, 5)
    .sort((a, b) => a.startTime - b.startTime);
}

export function getInteractionCount(style: string, selectedTypes: string[]) {
  const typeCount = Math.max(1, selectedTypes.filter((type) => type !== "chapters").length);
  if (style === "light") return Math.min(4, Math.max(2, typeCount));
  if (style === "intensive") return Math.min(12, Math.max(8, typeCount * 2));
  return Math.min(8, Math.max(5, typeCount + 2));
}

export function normalizeGeneratedInteractions(input: unknown, opts: { pauseVideo: boolean; durationSeconds: number; avoidDuplicateTimestamps?: boolean; adaptivePractice?: boolean }): AnyInteraction[] {
  if (!Array.isArray(input)) return [];
  const maxTimestamp = Math.max(0, opts.durationSeconds - 1);
  return input
    .map((item: any, idx) => {
      const type = item?.type;
      const timestamp = Math.min(maxTimestamp, Math.max(5, Number(item?.timestamp) || (idx + 1) * 30));
      const base = {
        id: `ai-gen-${randomUUID()}`,
        timestamp: Math.round(timestamp * 10) / 10,
        pauseVideo: type === "popup-text" ? Boolean(item?.pauseVideo) : opts.pauseVideo,
        x: Number.isFinite(Number(item?.x)) ? Number(item.x) : 50,
        y: Number.isFinite(Number(item?.y)) ? Number(item.y) : 45,
        title: String(item?.title || "AI Checkpoint").slice(0, 90),
        displayStyle: item?.displayStyle || "pause-modal",
        duration: Number(item?.duration) || 8,
        required: type !== "popup-text",
        contributesToScore: type === "multiple-choice" || type === "fill-blank" || type === "true-false",
        points: type === "multiple-choice" || type === "fill-blank" || type === "true-false" ? 1 : 0,
        ...(Number.isFinite(Number(item?.width)) ? { width: Number(item.width) } : {}),
        ...(Number.isFinite(Number(item?.height)) ? { height: Number(item.height) } : {}),
        ...generatedPracticeSettings(item, opts.adaptivePractice === true),
      };

      if (['matching','categorization','ordering'].includes(type)) {
        const activity = {
          ...base, type, pauseVideo:true, contributesToScore:true, points:1,
          prompt:String(item?.prompt || '').trim().slice(0,1000),
          explanation:String(item?.explanation || '').slice(0,2000),
          items:Array.isArray(item?.items) ? item.items.map((row:any)=>({id:String(row?.id || ''),text:String(row?.text || '').trim(),...(type !== 'ordering' ? {targetId:String(row?.targetId || '')} : {})})) : [],
          targets:type === 'ordering' ? [] : Array.isArray(item?.targets) ? item.targets.map((row:any)=>({id:String(row?.id || ''),text:String(row?.text || '').trim()})) : [],
        } as AnyInteraction;
        try { validateStructuredInteraction(activity); } catch { return null; }
        return activity;
      }

      if (type === "prediction-pause") {
        const rawOptions = Array.isArray(item?.options) ? item.options : [];
        const options = rawOptions.slice(0, 4).map((option: any, optIdx: number) => ({
          id: String(option?.id || `prediction-opt-${optIdx + 1}`),
          text: String(option?.text || '').trim().slice(0, 140),
          isExpectedOutcome: Boolean(option?.isExpectedOutcome) || undefined,
        }));
        if (options.length < 2 || options.some((option) => !option.text || /^prediction\s*\d*$/i.test(option.text))) return null;
        if (new Set(options.map((option) => option.text.toLowerCase())).size !== options.length) return null;
        return {
          ...base,
          type,
          prompt: String(item?.prompt || item?.question || "What do you think will happen next?").slice(0, 220),
          options: options.map((option: any) => ({ id: option.id, text: option.text, isExpectedOutcome: option.isExpectedOutcome })),
          allowConfidence: Boolean(item?.allowConfidence),
          confidenceScale: item?.confidenceScale || { lowLabel: "Guessing", mediumLabel: "Somewhat sure", highLabel: "Very sure" },
          revealMode: ["never", "immediate-after-resume", "at-reveal-timestamp"].includes(String(item?.revealMode)) ? item.revealMode : "never",
          revealTimestamp: Number.isFinite(Number(item?.revealTimestamp)) ? Number(item.revealTimestamp) : undefined,
          revealMessage: String(item?.revealMessage || item?.outcome || "").slice(0, 320) || undefined,
          contributesToScore: false,
          points: 0,
        } as AnyInteraction;
      }

      if (type === "confidence-answer") {
        const rawOptions = Array.isArray(item?.options) ? item.options : [];
        const options = rawOptions.slice(0, 4).map((option: any, optIdx: number) => ({
          id: String(option?.id || `confidence-opt-${optIdx + 1}`),
          text: String(option?.text || '').trim().slice(0, 140),
          isCorrect: Boolean(option?.isCorrect),
          feedback: String(option?.feedback || '').slice(0, 180),
        }));
        if (options.length < 3 || options.length > 4 || options.some((option) => !option.text)) return null;
        if (new Set(options.map(option => option.text.trim().toLowerCase())).size !== options.length) return null;
        if (options.filter((option) => option.isCorrect).length !== 1) return null;
        return { ...base, type, question: String(item?.question || 'Which answer is correct?').slice(0, 220), options, explanation: String(item?.explanation || '').slice(0, 260), confidencePrompt: String(item?.confidencePrompt || 'How confident are you?').slice(0, 120), contributesToScore: true, points: 1 } as AnyInteraction;
      }

      if (type === "spot-the-mistake") {
        const rawHotspots = Array.isArray(item?.hotspots) ? item.hotspots : [];
        const hotspots = rawHotspots.slice(0, 8).map((spot: any, spotIdx: number) => ({
          id: String(spot?.id || `mistake-${spotIdx + 1}`),
          x: clamp(Number(spot?.x), 0, 100),
          y: clamp(Number(spot?.y), 0, 100),
          correct: Boolean(spot?.correct),
          feedback: String(spot?.feedback || "Review this area against the procedure.").slice(0, 180),
        }));
        if (hotspots.length < 2) return null;
        return {
          ...base,
          type,
          question: String(item?.question || "").slice(0, 220),
          instruction: String(item?.instruction || "Click everything that violates the safety procedure.").slice(0, 220),
          hotspots,
          contributesToScore: true,
          points: 1,
        } as AnyInteraction;
      }

      if (type === "multiple-choice") {
        const rawOptions = Array.isArray(item?.options) ? item.options : [];
        const options = rawOptions.slice(0, 4).map((option: any, optIdx: number) => ({
          id: String(option?.id || `opt-${optIdx + 1}`),
          text: String(option?.text || `Option ${optIdx + 1}`).slice(0, 140),
          isCorrect: Boolean(option?.isCorrect),
          feedback: String(option?.feedback || (option?.isCorrect ? "Correct." : "Review the previous segment.")).slice(0, 180),
        }));
        if (options.some((option) => !option.text || /^option\s*[a-d]?\s*\d*$/i.test(option.text))) return null;
        if (new Set(options.map(option => option.text.trim().toLowerCase())).size !== options.length) return null;
        if (!options.some((option) => option.isCorrect)) return null;
        if (!item?.allowMultiple && options.filter((option) => option.isCorrect).length !== 1) return null;
        if (options.length < 3 || options.length > 4) return null;
        return {
          ...base,
          type,
          question: String(item?.question || "What key idea was just explained?").slice(0, 220),
          allowMultiple: Boolean(item?.allowMultiple),
          options,
          explanation: String(item?.explanation || "").slice(0, 260),
        } as AnyInteraction;
      }

      if (type === "fill-blank") {
        const correctAnswers = Array.isArray(item?.correctAnswers)
          ? item.correctAnswers.map((answer: any) => String(answer).trim()).filter(Boolean).slice(0, 4)
          : [String(item?.correctAnswer || "").trim()].filter(Boolean);
        const templateText = String(item?.templateText || "").slice(0, 260);
        const blank = templateText.match(/\[([^\]]+)\]/)?.[1]?.trim().toLowerCase();
        if (!correctAnswers.length || correctAnswers.some(answer => /^_+$/.test(answer)) || !blank || (templateText.match(/\[[^\]]+\]/g) || []).length !== 1 || (!/^_+$/.test(blank) && !correctAnswers.some((answer) => answer.toLowerCase() === blank))) return null;
        return {
          ...base,
          type,
          question: String(item?.question || item?.prompt || "Complete the key statement.").slice(0, 220),
          templateText: templateText.replace(/\[[^\]]+\]/g, "[_____]"),
          correctAnswers,
          caseSensitive: Boolean(item?.caseSensitive),
          explanation: String(item?.explanation || "").slice(0, 260),
        } as AnyInteraction;
      }

      if (type === "true-false") {
        if (typeof item?.isTrue !== "boolean") return null;
        return {
          ...base,
          type,
          question: String(item?.question || item?.statement || "This statement matches the video segment.").slice(0, 220),
          statement: String(item?.statement || item?.question || "This statement matches the video segment.").slice(0, 220),
          isTrue: Boolean(item?.isTrue),
          explanation: String(item?.explanation || "").slice(0, 260),
        } as AnyInteraction;
      }

      if (type === "popup-text") {
        return {
          ...base,
          type,
          pauseVideo: false,
          title: String(item?.title || "Key Insight").slice(0, 90),
          content: String(item?.content || item?.body || "Important concept highlighted by the AI.").slice(0, 320),
        } as AnyInteraction;
      }

      if (type === "concept-check") {
        return {
          ...base,
          type,
          title: String(item?.title || "Concept Check").slice(0, 90),
          question: String(item?.question || "Explain the key concept from this part of the lesson.").slice(0, 500),
          promptHint: String(item?.promptHint || "Answer using what you have learned so far.").slice(0, 240),
          evaluationHint: String(item?.evaluationHint || "Identify the main idea and explain it accurately.").slice(0, 1000),
        } as AnyInteraction;
      }

      if (type === "hotspot") {
        return {
          ...base,
          type,
          label: String(item?.label || item?.title || "Explore this detail").slice(0, 100),
          content: String(item?.content || "Review the key visual detail discussed in this moment.").slice(0, 320),
          icon: String(item?.icon || "target").slice(0, 40),
        } as AnyInteraction;
      }

      if (type === "code") {
        const codeLanguage = ["javascript", "html", "python"].includes(String(item?.codeLanguage))
          ? item.codeLanguage
          : "javascript";
        return {
          ...base,
          type,
          codeSnippet: String(item?.codeSnippet || "// Add a short practice snippet here.").slice(0, 4000),
          codeLanguage,
          description: String(item?.description || "Practice the concept introduced in this segment.").slice(0, 320),
        } as AnyInteraction;
      }

      if (type === "sticky-note") {
        const color = ["yellow", "blue", "green", "purple", "pink"].includes(String(item?.color))
          ? item.color
          : "yellow";
        return {
          ...base,
          type,
          content: String(item?.content || "Capture the key takeaway from this moment.").slice(0, 320),
          color,
          authorName: String(item?.authorName || "Instructor").slice(0, 100),
        } as AnyInteraction;
      }

      return null;
    })
    .filter(Boolean)
    .sort((a: AnyInteraction, b: AnyInteraction) => a.timestamp - b.timestamp)
    .filter((item: AnyInteraction, index: number, items: AnyInteraction[]) =>
      !opts.avoidDuplicateTimestamps || index === 0 || item.timestamp !== items[index - 1].timestamp,
    ) as AnyInteraction[];
}

export function normalizeGeneratedBookmarks(input: unknown, durationSeconds: number): Bookmark[] {
  if (!Array.isArray(input)) return [];
  const maxTimestamp = Math.max(5, durationSeconds - 5);
  return input
    .flatMap((item: any, index) => {
      if (item?.type !== "chapter") return [];
      const timestamp = Math.min(maxTimestamp, Math.max(0, Number(item?.timestamp) || index * 60));
      return [{
        id: `ai-chapter-${Date.now()}-${index}`,
        timestamp: Math.round(timestamp * 10) / 10,
        label: String(item?.title || item?.label || "Chapter").slice(0, 90),
      }];
    })
    .sort((a, b) => a.timestamp - b.timestamp);
}

