import { screen } from '@testing-library/react';
import { renderWithProviders } from '../../../../../../packages/legacy-shared/src/test/utils/renderWithProviders';
import { NewProjectProcessingScreen } from '../NewProjectProcessingScreen';

test('renders processing states', () => {
  renderWithProviders(<NewProjectProcessingScreen />);
  expect(screen.getByTestId('new-project-processing-screen')).toBeInTheDocument();
  expect(screen.getByText(/transcript required/i)).toBeVisible();
  expect(screen.getByLabelText(/upload srt/i)).toBeVisible();
  expect(screen.getByRole('button', { name: /generate ai transcript fallback/i })).toBeVisible();
});
