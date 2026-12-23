import { screen } from '@testing-library/react';
import { renderWithProviders } from '../../../../../../packages/legacy-shared/src/test/utils/renderWithProviders';
import { EditorQuestionsScreen } from '../EditorQuestionsScreen';

test('renders editor questions view', () => {
  renderWithProviders(<EditorQuestionsScreen />);
  expect(screen.getByTestId('editor-questions-screen')).toBeInTheDocument();
  expect(screen.getByPlaceholderText(/search questions/i)).toBeVisible();
});
