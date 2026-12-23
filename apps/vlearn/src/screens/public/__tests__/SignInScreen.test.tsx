import { screen } from '@testing-library/react';
import { renderWithProviders } from '../../../../../../packages/legacy-shared/src/test/utils/renderWithProviders';
import { SignInScreen } from '../SignInScreen';

test('renders sign in form', () => {
  renderWithProviders(<SignInScreen />);
  expect(screen.getByTestId('sign-in-screen')).toBeInTheDocument();
  expect(screen.getByPlaceholderText(/name@domain\.com/i)).toBeVisible();
});
