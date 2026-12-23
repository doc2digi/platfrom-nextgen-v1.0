import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { VideoUploadInput } from '../VideoUploadInput';
import { fetchVideoUploadLimits } from '../../../../infrastructure/src/client/videoUploadService';

vi.mock('../../../../infrastructure/src/client/videoUploadService', () => ({ fetchVideoUploadLimits: vi.fn(), uploadLessonVideo: vi.fn() }));
afterEach(cleanup);

test('organization restriction explains workspace billing and hosted links remain available', async () => {
  vi.mocked(fetchVideoUploadLimits).mockResolvedValue({ planId: 'free', workspaceKind: 'organization', maxFileBytes: 0, storageBytes: 0, usedBytes: 0 });
  render(<VideoUploadInput onUploaded={vi.fn()} onBusyChange={vi.fn()} />);
  expect(await screen.findByText(/active subscription for your organization/)).toHaveTextContent('You can still use YouTube and hosted video links.');
  expect(screen.queryByLabelText('Upload video file')).not.toBeInTheDocument();
});

test('server-granted upload access shows the file picker', async () => {
  vi.mocked(fetchVideoUploadLimits).mockResolvedValue({ planId: 'organisation', workspaceKind: 'individual', maxFileBytes: 2 * 1024 ** 3, storageBytes: 100 * 1024 ** 3, usedBytes: 0 });
  render(<VideoUploadInput onUploaded={vi.fn()} onBusyChange={vi.fn()} />);
  expect(await screen.findByLabelText('Upload video file')).toBeEnabled();
  expect(screen.queryByText(/require an active/)).not.toBeInTheDocument();
});
