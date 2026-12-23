import { screen } from '@testing-library/react';
import { renderWithProviders } from '../../../../../../packages/legacy-shared/src/test/utils/renderWithProviders';
import { createTestProject } from '../../../../../../packages/legacy-shared/src/test/fixtures/projectFixtures';
import { HomeScreen } from '../HomeScreen';
import { vi } from 'vitest';
vi.mock('../../../../../../packages/infrastructure/src/client/learnerLibraryService', () => ({ getLearnerLibrary: async () => ({ enrolled: [], discoverable: [] }), startLibraryLesson: vi.fn() }));

test('renders creator home screen', () => {
  renderWithProviders(<HomeScreen />);
  expect(screen.getByTestId('home-screen')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'My learning' })).toBeVisible();
  expect(screen.getByRole('button', { name: /create interactive lesson/i })).toBeVisible();
  expect(screen.getByText(/create your first interactive video lesson/i)).toBeVisible();
  expect(screen.queryByText(/template spotlight/i)).not.toBeInTheDocument();
});

test('shows every available template with preview and use actions', () => {
  renderWithProviders(<HomeScreen />, {
    templates: [
      createTestProject({ id: 'template-1', title: 'Phishing basics' }),
      createTestProject({ id: 'template-2', title: 'Workplace safety' }),
    ],
  });

  expect(screen.getByText('2 example lessons')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Preview Phishing basics' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Preview Workplace safety' })).toBeVisible();
  expect(screen.getAllByRole('button', { name: /use example lesson/i })).toHaveLength(2);
});
