import type { TranscriptSegment } from './types';

// Split on caption boundaries, preserving every caption exactly once.
export function timelineChunks(transcript: TranscriptSegment[]) {
  const pieces = transcript.flatMap(s => {
    const count = Math.ceil(s.text.length / 3000);
    return Array.from({ length: count }, (_, i) => ({ ...s, startTime: s.startTime + (s.endTime - s.startTime) * i / count, endTime: s.startTime + (s.endTime - s.startTime) * (i + 1) / count, text: s.text.slice(i * 3000, (i + 1) * 3000) }));
  }).sort((a,b) => a.startTime - b.startTime);
  const chunks: { start: number; end: number; transcript: TranscriptSegment[] }[] = [];
  let current: TranscriptSegment[] = [], chars = 0;
  for (const segment of pieces) {
    if (current.length && (chars + segment.text.length + 24 > 7000 || segment.endTime - current[0].startTime > 240)) {
      chunks.push({ start: current[0].startTime, end: current.at(-1)!.endTime, transcript: current }); current = []; chars = 0;
    }
    current.push(segment); chars += segment.text.length + 24;
  }
  if (current.length) chunks.push({ start: current[0].startTime, end: current.at(-1)!.endTime, transcript: current });
  return chunks;
}

export function generationCreditCost(transcript: TranscriptSegment[], style: 'light' | 'balanced' | 'intensive' | 'assessment', adaptivePractice = false) {
  return (adaptivePractice ? 4 : 1) * timelineChunks(transcript).length * (style === 'light' || style === 'assessment' ? 2 : style === 'intensive' ? 4 : 3);
}
