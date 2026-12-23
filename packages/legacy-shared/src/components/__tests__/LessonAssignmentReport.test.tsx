import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { LessonAssignmentReport } from '../LessonAssignmentReport';
import { fetchLessonAssignmentReport } from '../../../../infrastructure/src/client/lessonAssignmentReportService';
vi.mock('../../../../infrastructure/src/client/lessonAssignmentReportService', () => ({ fetchLessonAssignmentReport: vi.fn() }));
vi.mock('../../app/providers/AuthProvider', () => ({ useAuth: () => ({ user: { uid: 'creator' }, accountAccess: { role: 'organization_admin', orgId: 'school' } }) }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });
const lesson = { deploymentId: 'd1', projectId: 'p1', title: 'Fractions', versionLabel: '1', status: 'published', creatorUid: 'c1', creatorName: 'Teacher One', organizationId: 'school', assignedCount: 1, invitedCount: 0, learners: [{ uid: 's1', email: 'student@example.com', name: 'Student One', assignedBy: 'School Admin', assignedAt: 1, status: 'assigned' as const }] };
test('shows assignment counts before activity, learner roster, inverse lookup and creator filtering', async () => {
  vi.mocked(fetchLessonAssignmentReport).mockResolvedValue({ scope: 'organization', lessons: [lesson, { ...lesson, deploymentId: 'd2', title: 'Algebra', creatorUid: 'c2', creatorName: 'Teacher Two', assignedCount: 0, learners: [] }] });
  render(<LessonAssignmentReport />);
  expect(await screen.findByText('Fractions')).toBeInTheDocument();
  expect(screen.getByText(/1 assigned · 0 pending invitations/)).toBeInTheDocument();
  expect(screen.getByText('School Admin')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Filter assignment creator'), { target: { value: 'c1' } });
  expect(screen.queryByText('Algebra')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'By learner' }));
  expect(screen.getByText('Student One')).toBeInTheDocument();
  expect(screen.getByText(/Fractions · Version 1 · Creator: Teacher One/)).toBeInTheDocument();
});
test('failed loads can be retried without showing empty counts as success', async () => {
  vi.mocked(fetchLessonAssignmentReport).mockRejectedValueOnce(new Error('Temporarily unavailable')).mockResolvedValueOnce({ scope: 'creator', lessons: [lesson] });
  render(<LessonAssignmentReport />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Temporarily unavailable');
  fireEvent.click(screen.getByRole('button', { name: 'Refresh assignments' }));
  await waitFor(() => expect(screen.getByText('Fractions')).toBeInTheDocument());
});

test('published lesson pages can defer report reads until requested', async () => {
  vi.mocked(fetchLessonAssignmentReport).mockResolvedValue({ scope: 'creator', lessons: [lesson] });
  render(<LessonAssignmentReport initiallyOpen={false} />);
  expect(fetchLessonAssignmentReport).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'View assignment report' }));
  expect(await screen.findByText('Fractions')).toBeInTheDocument();
});
