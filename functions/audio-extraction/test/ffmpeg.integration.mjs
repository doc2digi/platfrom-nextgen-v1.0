import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import ffmpegPath from 'ffmpeg-static';
import { extractAudio } from '../src/extract.mjs';

const exec = promisify(execFile);
test('real FFmpeg extracts chunked audio and reports silent videos clearly', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'vlearn-audio-test-'));
  try {
    const input = path.join(directory, 'sample.mp4');
    await exec(ffmpegPath, ['-hide_banner', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=601', '-c:a', 'aac', input], { windowsHide: true });
    const output = path.join(directory, 'output'); await mkdir(output);
    const chunks = await extractAudio(ffmpegPath, input, output, new AbortController().signal);
    assert.equal(chunks.length, 2);
    assert.ok(chunks[1].startSeconds >= 599 && chunks[1].startSeconds <= 601);
    assert.ok(chunks[0].bytes < 5 * 1024 ** 2);
    const silent = path.join(directory, 'silent.mp4');
    await exec(ffmpegPath, ['-hide_banner', '-y', '-f', 'lavfi', '-i', 'color=black:s=32x32:d=1', '-c:v', 'mpeg4', silent], { windowsHide: true });
    await assert.rejects(() => extractAudio(ffmpegPath, silent, output, new AbortController().signal), /NO_AUDIO_STREAM/);
  } finally {
    if (path.dirname(path.resolve(directory)) === path.resolve(tmpdir()) && path.basename(directory).startsWith('vlearn-audio-test-')) await rm(directory, { recursive: true, force: true });
  }
});
