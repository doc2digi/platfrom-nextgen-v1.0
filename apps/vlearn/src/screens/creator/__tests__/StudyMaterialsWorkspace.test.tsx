import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { StudyMaterialsWorkspace } from '../components/editor/StudyMaterialsWorkspace';

test('creates a timed summary without replacing resource links', async () => {
  const user = userEvent.setup(); const onChange = vi.fn();
  const resources = [{ id: 'r', kind: 'link' as const, title: 'Reading', startTime: 0, endTime: 60, url: 'https://example.com/' }];
  render(<StudyMaterialsWorkspace mode="summaries" materials={{ resources }} duration={120} currentTime={10} onChange={onChange} onSeek={vi.fn()} />);
  await user.click(screen.getByRole('button', { name: 'Add section summary' }));
  await user.type(screen.getByLabelText('Title'), 'Key ideas');
  await user.type(screen.getByLabelText('Section summary'), 'Compare the two approaches.');
  await user.click(screen.getByRole('button', { name: 'Save summary' }));
  expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ resources, sectionSummaries: [expect.objectContaining({ title: 'Key ideas', startTime: 10, endTime: 70, summary: 'Compare the two approaches.' })] }));
});

test('rejects unsafe resource links and invalid time ranges before saving', async () => {
  const user = userEvent.setup(); const onChange = vi.fn();
  render(<StudyMaterialsWorkspace mode="resources" duration={120} currentTime={0} onChange={onChange} onSeek={vi.fn()} />);
  await user.click(screen.getByRole('button', { name: 'Add resource' }));
  await user.type(screen.getByLabelText('Title'), 'Practice');
  await user.type(screen.getByLabelText('External link'), 'javascript:alert(1)');
  await user.click(screen.getByRole('button', { name: 'Save resource' }));
  expect(screen.getByRole('alert')).toHaveTextContent('valid http:// or https://');
  expect(onChange).not.toHaveBeenCalled();
  await user.clear(screen.getByLabelText('External link'));
  await user.type(screen.getByLabelText('External link'), 'https://example.com/practice');
  await user.clear(screen.getByLabelText('End time'));
  await user.type(screen.getByLabelText('End time'), '03:00');
  await user.click(screen.getByRole('button', { name: 'Save resource' }));
  expect(screen.getByRole('alert')).toHaveTextContent('within the video');
  await user.clear(screen.getByLabelText('End time'));
  await user.type(screen.getByLabelText('End time'), '01:30');
  await user.click(screen.getByRole('button', { name: 'Save resource' }));
  expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ resources: [expect.objectContaining({ kind: 'link', url: 'https://example.com/practice', endTime: 90 })] }));
});
