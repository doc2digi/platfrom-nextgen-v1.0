import { screen } from '@testing-library/react';
import { renderWithProviders } from '../../../../../../packages/legacy-shared/src/test/utils/renderWithProviders';
import { LearnerSummaryScreen } from '../LearnerSummaryScreen';

test('renders learner summary', () => {
  renderWithProviders(<LearnerSummaryScreen />);
  expect(screen.getByTestId('learner-summary-screen')).toBeInTheDocument();
  expect(screen.getByText(/5 \/ 6/i)).toBeVisible();
});
