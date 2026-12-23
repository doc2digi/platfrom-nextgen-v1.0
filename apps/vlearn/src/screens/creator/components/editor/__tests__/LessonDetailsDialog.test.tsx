import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { createTestProject } from '../../../../../../../../packages/legacy-shared/src/test/fixtures/projectFixtures';
import { LessonDetailsDialog } from '../LessonDetailsDialog';

test('edits both descriptions and source URL, then saves the details', () => {
  const onSave = vi.fn();
  render(<LessonDetailsDialog project={createTestProject({ description: 'Short summary', longDescription: 'Full overview' })} onClose={vi.fn()} onSave={onSave} />);

  fireEvent.change(screen.getByLabelText('Short description'), { target: { value: 'Updated summary' } });
  fireEvent.change(screen.getByLabelText('Long description'), { target: { value: 'Updated full overview' } });
  fireEvent.change(screen.getByLabelText('Video source URL'), { target: { value: 'https://example.com/new-video.mp4' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save details' }));

  expect(onSave).toHaveBeenCalledWith({
    title: 'Test Project',
    description: 'Updated summary',
    longDescription: 'Updated full overview',
    videoUrl: 'https://example.com/new-video.mp4',
  });
});

test('keeps invalid replacement URLs from being saved', () => {
  const onSave = vi.fn();
  render(<LessonDetailsDialog project={createTestProject()} onClose={vi.fn()} onSave={onSave} />);
  fireEvent.change(screen.getByLabelText('Video source URL'), { target: { value: 'not-a-url' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save details' }));
  expect(screen.getByText('Enter a valid HTTPS video URL.')).toBeVisible();
  expect(onSave).not.toHaveBeenCalled();
});
