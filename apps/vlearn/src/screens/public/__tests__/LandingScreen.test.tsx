import { screen } from '@testing-library/react';
import { renderWithProviders } from '../../../../../../packages/legacy-shared/src/test/utils/renderWithProviders';
import { LandingScreen } from '../LandingScreen';

test('renders landing screen hero and cta', () => {
  renderWithProviders(<LandingScreen />);
  expect(screen.getByTestId('landing-screen')).toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: /start free/i })[0]).toBeVisible();
});
