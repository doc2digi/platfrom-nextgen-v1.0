import { act, render, screen, cleanup, fireEvent } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { VideoAudioJobStatus } from '../VideoAudioJobStatus';
const mocks = vi.hoisted(() => ({ fetch: vi.fn(), transcript: vi.fn(), queue: vi.fn() }));
vi.mock('../../../../infrastructure/src/client/videoUploadService', () => ({
  uploadedVideoId: (url: string) => url === 'managed-video' ? 'upload' : null,
  fetchVideoAudioJob: mocks.fetch, fetchVideoTranscript: mocks.transcript, queueVideoTranscription: mocks.queue,
}));
afterEach(() => { cleanup(); vi.useRealTimers(); vi.resetAllMocks(); });

test('does not poll external videos or YouTube', () => {
  render(<VideoAudioJobStatus videoUrl="https://youtube.com/watch?v=example" />);
  expect(mocks.fetch).not.toHaveBeenCalled();
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
});

test('normal editing does not poll or show processing warnings before a transcript request', () => {
  render(<VideoAudioJobStatus videoUrl="managed-video" onUseTranscript={vi.fn()} />);
  expect(mocks.fetch).not.toHaveBeenCalled();
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Generate transcript' })).toBeVisible();
});

test('a requested transcript is queued once when audio is ready', async () => {
  vi.useFakeTimers();
  mocks.fetch.mockResolvedValueOnce({ status: 'completed', transcription: null }).mockResolvedValue({ status: 'completed', transcription: { status: 'completed', segmentCount: 1 } });
  render(<VideoAudioJobStatus videoUrl="managed-video" onUseTranscript={vi.fn()} />);
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Generate transcript' }));
  });
  expect(mocks.queue).toHaveBeenCalledWith('upload');
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(screen.getByRole('status')).toHaveTextContent('Transcript ready.');
  expect(mocks.queue).toHaveBeenCalledTimes(1);
});

test('temporary status failures offer a neutral progress check only after requesting transcription', async () => {
  vi.useFakeTimers(); mocks.fetch.mockRejectedValue(new Error('Network unavailable'));
  render(<VideoAudioJobStatus videoUrl="managed-video" onUseTranscript={vi.fn()} />);
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Generate transcript' }));
  });
  await act(async () => { await vi.advanceTimersByTimeAsync(10000); });
  expect(screen.queryByText(/Audio status is temporarily unavailable/)).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Check transcript progress' })).toBeVisible();
});
test('polls queued jobs until completion, then stops', async () => {
  vi.useFakeTimers();
  mocks.fetch.mockResolvedValueOnce({ status: 'queued' }).mockResolvedValue({ status: 'completed', transcription: { status: 'completed', segmentCount: 1 } });
  render(<VideoAudioJobStatus videoUrl="managed-video" onUseTranscript={vi.fn()} />);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Generate transcript' })); });
  expect(screen.getByRole('status')).toHaveTextContent('queued');
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(screen.getByRole('status')).toHaveTextContent('Transcript ready.');
  await act(async () => { await vi.advanceTimersByTimeAsync(15000); });
  expect(mocks.fetch).toHaveBeenCalledTimes(2);
});
test('shows an actionable no-audio result without claiming transcription is ready', async () => {
  mocks.fetch.mockResolvedValue({ status: 'failed', error: 'NO_AUDIO_STREAM' });
  render(<VideoAudioJobStatus videoUrl="managed-video" onUseTranscript={vi.fn()} />);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Generate transcript' })); });
  expect(await screen.findByRole('status')).toHaveTextContent('no audio track');
  expect(screen.getByRole('status')).toHaveTextContent('add a transcript manually');
});

test('keeps polling transcription after audio completes and applies saved captions', async () => {
  vi.useFakeTimers();
  const apply = vi.fn();
  const segments = [{ startTime: 0, endTime: 2, text: 'Hello' }];
  mocks.transcript.mockResolvedValue({ segments });
  mocks.fetch.mockResolvedValueOnce({ status: 'completed', transcription: { status: 'running', nextChunk: 1, chunkCount: 2 } }).mockResolvedValue({ status: 'completed', transcription: { status: 'completed', segmentCount: 1 } });
  render(<VideoAudioJobStatus videoUrl="managed-video" onUseTranscript={apply} />);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Generate transcript' })); });
  expect(screen.getByRole('status')).toHaveTextContent('Transcribing audio (1/2 chunks)');
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Use generated transcript' })); });
  expect(apply).toHaveBeenCalledWith(segments);
});

test('existing captions are preserved and quota blocks stop polling', async () => {
  mocks.fetch.mockResolvedValue({ status: 'completed', transcription: { status: 'completed', segmentCount: 1 } });
  const view = render(<VideoAudioJobStatus videoUrl="managed-video" hasTranscript onUseTranscript={vi.fn()} />);
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  expect(mocks.fetch).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: 'Use generated transcript' })).not.toBeInTheDocument();
  view.unmount();
  mocks.fetch.mockResolvedValue({ status: 'completed', transcription: { status: 'blocked', error: 'TRANSCRIPTION_LIMIT' } });
  render(<VideoAudioJobStatus videoUrl="managed-video" onUseTranscript={vi.fn()} />);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Generate transcript' })); });
  expect(await screen.findByRole('status')).toHaveTextContent('monthly transcription allowance');
});
