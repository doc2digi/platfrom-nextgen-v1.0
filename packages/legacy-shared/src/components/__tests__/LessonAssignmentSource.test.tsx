import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { LessonAssignmentSource } from '../LessonAssignmentSource';
import type { LearnerLibraryLesson } from '../../../../infrastructure/src/client/learnerLibraryService';
afterEach(cleanup);
const lesson: LearnerLibraryLesson = { deploymentId: 'd', title: 'Lesson', versionLabel: '1', description: '', thumbnailUrl: '', durationSeconds: 120, visibility: 'invite_only' };
test('shows the recorded assigner and inviter explicitly', () => {
  const { rerender } = render(<LessonAssignmentSource lesson={{ ...lesson, assigned: true, assignedByName: 'School Admin' }} />);
  expect(screen.getByText('Assigned by School Admin')).toBeVisible();
  rerender(<LessonAssignmentSource lesson={{ ...lesson, invited: true, assignedByName: 'Teacher' }} />);
  expect(screen.getByText('Invited by Teacher')).toBeVisible();
});
test('explains missing legacy attribution without inventing a sender', () => {
  render(<LessonAssignmentSource lesson={{ ...lesson, invited: true, assignedByName: 'Assignment source unavailable', publisherName: 'Lesson Creator' }} />);
  expect(screen.getByText('Published by Lesson Creator')).toBeVisible();
  expect(screen.getByText('Shared with you by invitation')).toBeVisible();
  expect(screen.queryByText(/Name not recorded/)).not.toBeInTheDocument();
  expect(screen.queryByText('Invited by Lesson Creator')).not.toBeInTheDocument();
});

test('distinguishes the publisher from the administrator who assigned the lesson', () => {
  render(<LessonAssignmentSource lesson={{ ...lesson, assigned: true, assignedByName: 'School Admin', publisherName: 'Science Teacher' }} />);
  expect(screen.getByText('Published by Science Teacher')).toBeVisible();
  expect(screen.getByText('Assigned by School Admin')).toBeVisible();
});
test.each(['organization', 'free_platform'] as const)('shows publisher without assignment copy for %s lessons', visibility => {
  render(<LessonAssignmentSource lesson={{ ...lesson, visibility, publisherName: 'Lesson Creator' }} />);
  expect(screen.getByText('Published by Lesson Creator')).toBeVisible();
  expect(screen.queryByText(/No individual assignment|Available through/)).not.toBeInTheDocument();
});
