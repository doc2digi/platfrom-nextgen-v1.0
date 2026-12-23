import { spawn } from 'node:child_process';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';

export const MAX_DURATION_SECONDS = 4 * 60 * 60;
export const CHUNK_SECONDS = 600;
export class PermanentExtractionError extends Error {}

export function extractionArgs(inputPath, directory, contentType = 'video/mp4') {
  if (!['video/mp4', 'video/webm'].includes(contentType)) throw new PermanentExtractionError('INVALID_MEDIA');
  return ['-hide_banner', '-nostdin', '-y', '-threads', '2', '-protocol_whitelist', 'file,pipe',
    '-f', contentType === 'video/webm' ? 'matroska' : 'mov', '-i', inputPath, '-map', '0:a:0', '-vn', '-sn', '-dn',
    '-ac', '1', '-ar', '16000', '-c:a', 'libmp3lame', '-b:a', '32k',
    '-t', String(MAX_DURATION_SECONDS + 1), '-f', 'segment', '-segment_time', String(CHUNK_SECONDS),
    '-segment_list', path.join(directory, 'chunks.csv'), '-segment_list_type', 'csv',
    '-reset_timestamps', '1', path.join(directory, 'chunk-%03d.mp3')];
}

export function parseChunkList(text) {
  const chunks = text.trim().split(/\r?\n/).filter(Boolean).map((line, index) => {
    const [name, start, end] = line.split(',');
    const startSeconds = Number(start);
    const endSeconds = Number(end);
    if (!/^chunk-\d{3}\.mp3$/.test(name) || !Number.isFinite(startSeconds) || !Number.isFinite(endSeconds) || startSeconds < 0 || endSeconds <= startSeconds || endSeconds - startSeconds > CHUNK_SECONDS + 1) {
      throw new PermanentExtractionError('INVALID_AUDIO_SEGMENTS');
    }
    return { index, name, startSeconds, endSeconds };
  });
  if (!chunks.length) throw new PermanentExtractionError('NO_AUDIO_STREAM');
  for (let i = 1; i < chunks.length; i++) {
    if (Math.abs(chunks[i].startSeconds - chunks[i - 1].endSeconds) > 0.1 || chunks[i].name === chunks[i - 1].name) throw new PermanentExtractionError('INVALID_AUDIO_SEGMENTS');
  }
  if (chunks.at(-1).endSeconds > MAX_DURATION_SECONDS + 0.1) throw new PermanentExtractionError('VIDEO_TOO_LONG');
  return chunks;
}

export async function extractAudio(binary, inputPath, directory, signal, contentType = 'video/mp4') {
  await new Promise((resolve, reject) => {
    const child = spawn(binary, extractionArgs(inputPath, directory, contentType), { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'], signal, killSignal: 'SIGKILL' });
    let stderr = '';
    child.stderr.on('data', data => { stderr = (stderr + data.toString()).slice(-16_000); });
    child.once('error', reject);
    child.once('close', code => {
      if (code === 0) return resolve();
      if (/matches no streams|does not contain any stream/i.test(stderr)) return reject(new PermanentExtractionError('NO_AUDIO_STREAM'));
      if (/Invalid data found|moov atom not found|EBML header parsing failed/i.test(stderr)) return reject(new PermanentExtractionError('INVALID_MEDIA'));
      reject(new Error(signal.aborted ? 'EXTRACTION_TIMEOUT' : 'FFMPEG_FAILED'));
    });
  });
  const chunks = parseChunkList(await readFile(path.join(directory, 'chunks.csv'), 'utf8'));
  const names = new Set(await readdir(directory));
  for (const chunk of chunks) {
    if (!names.has(chunk.name)) throw new PermanentExtractionError('INVALID_AUDIO_SEGMENTS');
    chunk.bytes = (await stat(path.join(directory, chunk.name))).size;
    if (chunk.bytes <= 0 || chunk.bytes > 5 * 1024 ** 2) throw new PermanentExtractionError('INVALID_AUDIO_SEGMENTS');
  }
  return chunks;
}
