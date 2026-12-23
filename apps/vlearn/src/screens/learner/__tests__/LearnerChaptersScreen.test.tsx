import { screen } from '@testing-library/react';
import { renderWithProviders } from '../../../../../../packages/legacy-shared/src/test/utils/renderWithProviders';
import { LearnerChaptersScreen } from '../LearnerChaptersScreen';

test('renders learner chapters', () => {
  renderWithProviders(<LearnerChaptersScreen />);
  expect(screen.getByTestId('learner-chapters-screen')).toBeInTheDocument();
  expect(screen.getByText(/review/i)).toBeVisible();
});
