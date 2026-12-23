import { screen } from '@testing-library/react';
import { renderWithProviders } from '../../../../../../packages/legacy-shared/src/test/utils/renderWithProviders';
import { NewProjectSuccessScreen } from '../NewProjectSuccessScreen';

test('renders project success handoff', () => {
  renderWithProviders(<NewProjectSuccessScreen />);
  expect(screen.getByTestId('new-project-success-screen')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /open editor/i })).toBeVisible();
});
