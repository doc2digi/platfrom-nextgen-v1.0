import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractionArgs, parseChunkList, PermanentExtractionError } from '../src/extract.mjs';

test('chunk offsets preserve the original timeline', () => {
  const chunks = parseChunkList('chunk-000.mp3,0,600.012\nchunk-001.mp3,600.012,780.024\n');
  assert.equal(chunks[1].startSeconds, 600.012);
  assert.equal(chunks[1].endSeconds, 780.024);
});
test('rejects unsafe paths, gaps, invalid times and oversized segments', () => {
  for (const text of ['../other.mp3,0,1', 'chunk-000.mp3,NaN,1', 'chunk-000.mp3,0,999', 'chunk-000.mp3,0,5\nchunk-001.mp3,8,10', 'chunk-000.mp3,-1,5']) {
    assert.throws(() => parseChunkList(text), PermanentExtractionError);
  }
});
test('four-hour limit rejects truncation instead of silently producing a partial transcript', () => {
  const text = Array.from({ length: 25 }, (_, i) => `chunk-${String(i).padStart(3, '0')}.mp3,${i * 600},${Math.min((i + 1) * 600, 14401)}`).join('\n');
  assert.throws(() => parseChunkList(text), /VIDEO_TOO_LONG/);
});
test('FFmpeg reads local files only and generates compact mono audio', () => {
  const args = extractionArgs('C:/safe/video', 'C:/safe/output');
  assert.equal(args[args.indexOf('-protocol_whitelist') + 1], 'file,pipe');
  assert.equal(args[args.indexOf('-ac') + 1], '1');
  assert.equal(args[args.indexOf('-b:a') + 1], '32k');
  assert.ok(args.includes('-nostdin'));
});
