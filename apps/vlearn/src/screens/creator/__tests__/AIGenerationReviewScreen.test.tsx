import { screen } from '@testing-library/react';
import { renderWithProviders } from '../../../../../../packages/legacy-shared/src/test/utils/renderWithProviders';
import { AIGenerationReviewScreen } from '../AIGenerationReviewScreen';

test('renders ai generation review', () => {
  renderWithProviders(<AIGenerationReviewScreen />);
  expect(screen.getByTestId('ai-generation-review-screen')).toBeInTheDocument();
  expect(screen.getByText(/lesson not found/i)).toBeVisible();
});
