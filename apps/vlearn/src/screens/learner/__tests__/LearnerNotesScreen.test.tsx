import { screen } from '@testing-library/react';
import { renderWithProviders } from '../../../../../../packages/legacy-shared/src/test/utils/renderWithProviders';
import { LearnerNotesScreen } from '../LearnerNotesScreen';

test('renders learner notes', () => {
  renderWithProviders(<LearnerNotesScreen />);
  expect(screen.getByTestId('learner-notes-screen')).toBeInTheDocument();
  expect(screen.getByPlaceholderText(/write a new study note/i)).toBeVisible();
});
