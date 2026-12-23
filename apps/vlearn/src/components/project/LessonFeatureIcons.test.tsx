import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { LessonFeatureIcons } from './LessonFeatureIcons';
import { summarizeProject } from '../../../../../packages/domain/src/project/projectSummary';
import { createTestProject } from '../../../../../packages/legacy-shared/src/test/fixtures/projectFixtures';

test('summary preserves lesson features and duration without downloading settings', () => {
  const summary = summarizeProject(createTestProject({ duration: 3725, aiTutorEnabled: true, playbackRestrictions: { sequentialViewing: true }, publishing: { certification: { enabled: true } as any } }));
  render(<LessonFeatureIcons project={summary} />);
  expect(screen.getByLabelText('Video duration: 1:02:05')).toBeVisible();
  expect(screen.getByLabelText('Assessment enabled')).toBeVisible();
  expect(screen.getByLabelText('No-skip playback enabled')).toBeVisible();
  expect(screen.getByLabelText('AI help enabled')).toBeVisible();
  expect(summary).not.toHaveProperty('publishing');
});

test('disabled features stay visible and explicit AI help setting overrides tutor default', () => {
  render(<LessonFeatureIcons project={createTestProject({ duration: 65, aiTutorEnabled: true, publishing: { learnerExperience: { showAskAI: false } as any } })} />);
  expect(screen.getByLabelText('Video duration: 1:05')).toBeVisible();
  expect(screen.getByLabelText('Assessment disabled')).toBeVisible();
  expect(screen.getByLabelText('No-skip playback disabled')).toBeVisible();
  expect(screen.getByLabelText('AI help disabled')).toBeVisible();
});
