import { screen } from '@testing-library/react';
import { renderWithProviders } from '../../../../../../packages/legacy-shared/src/test/utils/renderWithProviders';
import { AskAITutorScreen } from '../AskAITutorScreen';

test('renders ask ai tutor screen', () => {
  renderWithProviders(<AskAITutorScreen />);
  expect(screen.getByTestId('ask-ai-tutor-screen')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /ask ai/i })).toBeVisible();
});
