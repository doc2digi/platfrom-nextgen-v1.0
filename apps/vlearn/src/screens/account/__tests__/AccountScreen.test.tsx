import { screen } from '@testing-library/react';
import { renderWithProviders } from '../../../../../../packages/legacy-shared/src/test/utils/renderWithProviders';
import { AccountScreen } from '../AccountScreen';

test('renders account screen', () => {
  renderWithProviders(<AccountScreen />);
  expect(screen.getByTestId('account-screen')).toBeInTheDocument();
  expect(screen.getByText(/demo creator/i)).toBeVisible();
});
