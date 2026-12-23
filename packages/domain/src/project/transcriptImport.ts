import type { TranscriptSegment } from './types';

const TIMESTAMP_RANGE = /^(\d{1,2}:)?\d{1,2}:\d{2}[,.]\d{1,3}\s+-->\s+(\d{1,2}:)?\d{1,2}:\d{2}[,.]\d{1,3}(?:\s+.*)?$/;
const TIMESTAMPED_TEXT = /^(?:\[)?(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?:[,.](\d{1,3}))?(?:\])?\s*(?:[-|:]\s*)?(.*)$/;
const TIMESTAMP_ONLY = /^\s*(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?:[,.]\d{1,3})?\s*$/;

function toSeconds(value: string) {
  const normalized = value.trim().replace(',', '.');
  const parts = normalized.split(':');
  const seconds = Number(parts.pop());
  const minutes = Number(parts.pop() ?? 0);
  const hours = Number(parts.pop() ?? 0);

  if (![hours, minutes, seconds].every(Number.isFinite) || seconds >= 60 || minutes >= 60) {
    return null;
  }

  return hours * 3600 + minutes * 60 + seconds;
}

function cleanCueText(lines: string[]) {
  return lines
    .map((line) => line.replace(/<[^>]+>/g, '').trim())
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseSubtitleFile(content: string) {
  const lines = content.replace(/^\uFEFF/, '').replace(/\r/g, '').split('\n');
  const segments: TranscriptSegment[] = [];
  let cursor = 0;

  while (cursor < lines.length) {
    const line = lines[cursor].trim();
    if (!line || line === 'WEBVTT' || line.startsWith('NOTE')) {
      cursor += 1;
      continue;
    }

    if (/^\d+$/.test(line)) {
      cursor += 1;
    }

    const timingLine = lines[cursor]?.trim();
    if (!timingLine || !TIMESTAMP_RANGE.test(timingLine)) {
      cursor += 1;
      continue;
    }

    const [startValue, endValue] = timingLine.split('-->').map((value) => value.trim().split(/\s+/)[0]);
    const startTime = toSeconds(startValue);
    const endTime = toSeconds(endValue);
    cursor += 1;

    const textLines: string[] = [];
    while (cursor < lines.length && lines[cursor].trim()) {
      textLines.push(lines[cursor]);
      cursor += 1;
    }

    const text = cleanCueText(textLines);
    if (startTime !== null && endTime !== null && endTime > startTime && text) {
      segments.push({
        id: `uploaded-segment-${segments.length + 1}`,
        startTime,
        endTime,
        text,
      });
    }
  }

  return segments;
}

function parseTimestampedText(content: string) {
  const entries = content
    .replace(/^\uFEFF/, '')
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line) => {
      const match = line.match(TIMESTAMPED_TEXT);
      if (!match) return [];

      const [, hours, minutes, seconds, milliseconds, text] = match;
      const startTime =
        Number(hours ?? 0) * 3600 +
        Number(minutes) * 60 +
        Number(seconds) +
        Number(`0.${milliseconds ?? 0}`);
      const cleanedText = cleanCueText([text]);

      return Number.isFinite(startTime) && cleanedText ? [{ startTime, text: cleanedText }] : [];
    })
    .sort((a, b) => a.startTime - b.startTime);

  return entries.map((entry, index) => ({
    id: `uploaded-segment-${index + 1}`,
    startTime: entry.startTime,
    endTime: Math.max(entry.startTime + 1, (entries[index + 1]?.startTime ?? entry.startTime + 5) - 0.1),
    text: entry.text,
  }));
}

function parsePlainText(content: string, duration: number) {
  const cleaned = cleanCueText([content]);
  if (!cleaned) return [];

  const sentences = cleaned.match(/[^.!?]+[.!?]+|[^.!?]+$/g)?.map((sentence) => sentence.trim()).filter(Boolean) ?? [];
  const chunks: string[] = [];
  for (const sentence of sentences) {
    const previous = chunks.at(-1);
    if (previous && previous.length + sentence.length + 1 <= 280) {
      chunks[chunks.length - 1] = `${previous} ${sentence}`;
    } else {
      chunks.push(sentence);
    }
  }

  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : Math.max(chunks.length * 8, 60);
  const secondsPerChunk = safeDuration / chunks.length;
  return chunks.map((text, index) => {
    const startTime = Math.round(index * secondsPerChunk * 10) / 10;
    const nextStart = (index + 1) * secondsPerChunk;
    return {
      id: `pasted-segment-${index + 1}`,
      startTime,
      endTime: Math.max(startTime + 1, Math.round((nextStart - 0.1) * 10) / 10),
      text,
    };
  });
}

/**
 * YouTube's "Show transcript" copy action often places each time on its own
 * line. Combine it with the following caption so it can be imported directly.
 */
export function normalizePastedTranscript(content: string) {
  const lines = content.replace(/[\r\u200B]/g, '').split('\n');
  const normalized: string[] = [];
  let changed = false;

  for (let index = 0; index < lines.length; index += 1) {
    const timestamp = lines[index].trim();
    if (!TIMESTAMP_ONLY.test(timestamp)) {
      normalized.push(lines[index]);
      continue;
    }

    const captionLines: string[] = [];
    let next = index + 1;
    while (next < lines.length && !TIMESTAMP_ONLY.test(lines[next].trim())) {
      if (lines[next].trim()) captionLines.push(lines[next].trim());
      next += 1;
    }

    if (captionLines.length) {
      normalized.push(`${timestamp} ${captionLines.join(' ')}`);
      changed = true;
      index = next - 1;
    } else {
      normalized.push(lines[index]);
    }
  }

  return changed ? normalized.join('\n') : content;
}

function parseAlternatingTimestampLines(content: string): TranscriptSegment[] {
  const lines = content.replace(/[\r\u200B]/g, '').split('\n');
  const segments: TranscriptSegment[] = [];
  let startTime: number | null = null;
  let captionLines: string[] = [];

  const commit = () => {
    const text = cleanCueText(captionLines);
    if (startTime !== null && text) {
      segments.push({
        id: `pasted-segment-${segments.length + 1}`,
        startTime,
        endTime: startTime + 5,
        text,
      });
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    const match = line.match(TIMESTAMP_ONLY);
    if (match) {
      commit();
      const [, hours, minutes, seconds] = match;
      startTime = Number(hours ?? 0) * 3600 + Number(minutes) * 60 + Number(seconds);
      captionLines = [];
    } else if (startTime !== null && line) {
      captionLines.push(line);
    }
  }
  commit();

  return segments.map((segment, index) => ({
    ...segment,
    endTime: Math.max(segment.startTime + 1, (segments[index + 1]?.startTime ?? segment.startTime + 5) - 0.1),
  }));
}

/** Imports copied captions, retaining supplied timestamps when available. */
export function parsePastedTranscript(content: string, duration: number): TranscriptSegment[] {
  const alternatingTimestampSegments = parseAlternatingTimestampLines(content);
  if (alternatingTimestampSegments.length > 0) return alternatingTimestampSegments;

  const normalized = normalizePastedTranscript(content);
  const timestampedSegments = parseTimestampedText(normalized);
  return timestampedSegments.length > 0 ? timestampedSegments : parsePlainText(normalized, duration);
}

export function parseTranscriptImport(filename: string, content: string): TranscriptSegment[] {
  const extension = filename.trim().toLowerCase().split('.').pop();
  if (!['srt', 'vtt', 'txt'].includes(extension ?? '')) {
    throw new Error('Choose an SRT, VTT, or timestamped TXT transcript file.');
  }

  const segments = extension === 'txt' ? parseTimestampedText(content) : parseSubtitleFile(content);
  if (segments.length === 0) {
    throw new Error(
      extension === 'txt'
        ? 'No timestamps were found. Use a TXT export with timestamps, or upload an SRT/VTT file.'
        : 'No valid subtitle cues were found in this file.',
    );
  }

  return segments;
}
