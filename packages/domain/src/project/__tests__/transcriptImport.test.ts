import { normalizePastedTranscript, parsePastedTranscript, parseTranscriptImport } from '../transcriptImport';

test('imports SRT cues with their original timing', () => {
  const transcript = parseTranscriptImport(
    'lesson.srt',
    `1\n00:00:01,000 --> 00:00:03,500\nWelcome to the lesson.\n\n2\n00:00:04,000 --> 00:00:06,000\nLet us begin.`,
  );

  expect(transcript).toEqual([
    { id: 'uploaded-segment-1', startTime: 1, endTime: 3.5, text: 'Welcome to the lesson.' },
    { id: 'uploaded-segment-2', startTime: 4, endTime: 6, text: 'Let us begin.' },
  ]);
});

test('imports timestamped plain text exports', () => {
  const transcript = parseTranscriptImport('lesson.txt', '[00:05] First point\n00:10 Second point');

  expect(transcript[0]).toMatchObject({ startTime: 5, endTime: 9.9, text: 'First point' });
  expect(transcript[1]).toMatchObject({ startTime: 10, endTime: 14.9, text: 'Second point' });
});

test('rejects plain text without timestamps', () => {
  expect(() => parseTranscriptImport('lesson.txt', 'A transcript without any timings.')).toThrow(
    'No timestamps were found',
  );
});

test('turns pasted plain text into ordered transcript segments', () => {
  const transcript = parsePastedTranscript('First concept. Second concept. Third concept.', 90);

  expect(transcript).toEqual([
    { id: 'pasted-segment-1', startTime: 0, endTime: 89.9, text: 'First concept. Second concept. Third concept.' },
  ]);
});

test('preserves timestamps when pasted text includes them', () => {
  const transcript = parsePastedTranscript('[00:05] First point\n00:10 Second point', 90);

  expect(transcript.map((segment) => segment.startTime)).toEqual([5, 10]);
});

test('normalizes YouTube alternating timestamp and caption lines', () => {
  const pasted = `0:06
is good and can be useful.
0:08
But just as in the offline world,
0:10
you also need to watch out for the occasional bandit.`;

  expect(normalizePastedTranscript(pasted)).toBe(`0:06 is good and can be useful.
0:08 But just as in the offline world,
0:10 you also need to watch out for the occasional bandit.`);
  expect(parsePastedTranscript(pasted, 60).map((segment) => segment.startTime)).toEqual([6, 8, 10]);
});

test('keeps every caption after consecutive YouTube timestamps and headings', () => {
  const pasted = `0:00
[MUSIC PLAYING]
0:02
0:03
SPEAKER: Most of the stuff you find on the web
0:06
is good and can be useful.
What is social engineering
0:10
You also need to watch out for bandits.`;

  const transcript = parsePastedTranscript(pasted, 60);
  expect(transcript.map((segment) => segment.startTime)).toEqual([0, 3, 6, 10]);
  expect(transcript[2].text).toContain('What is social engineering');
});
