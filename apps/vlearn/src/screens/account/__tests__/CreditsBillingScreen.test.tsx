import { screen } from '@testing-library/react';
import { renderWithProviders } from '../../../../../../packages/legacy-shared/src/test/utils/renderWithProviders';
import { CreditsBillingScreen } from '../../../../../../packages/ui/billing/CreditsBillingScreen';

test('renders credits billing screen', () => {
  renderWithProviders(<CreditsBillingScreen />);
  expect(screen.getByTestId('credits-billing-screen')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: /your subscription/i })).toBeVisible();
  expect(screen.getByRole('heading', { name: /need more ai credits/i })).toBeVisible();
});
