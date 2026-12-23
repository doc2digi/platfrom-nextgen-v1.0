import { screen } from '@testing-library/react';
import { renderWithProviders } from '../../../../../../packages/legacy-shared/src/test/utils/renderWithProviders';
import { RegisterScreen } from '../RegisterScreen';

test('renders register form', () => {
  renderWithProviders(<RegisterScreen />);
  expect(screen.getByTestId('register-screen')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Email me a sign-in code/i })).toBeVisible();
  expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument();
});
