import { screen } from '@testing-library/react';
import { renderWithProviders } from '../../../../../../packages/legacy-shared/src/test/utils/renderWithProviders';
import { NewProjectDetailsScreen } from '../NewProjectDetailsScreen';

test('renders project details form', () => {
  renderWithProviders(<NewProjectDetailsScreen />);
  expect(screen.getByTestId('new-project-details-screen')).toBeInTheDocument();
  expect(screen.getByLabelText(/youtube video url/i)).toBeVisible();
  expect(screen.getByPlaceholderText(/what will learners learn/i)).toBeVisible();
  expect(screen.getByRole('button', { name: /^back$/i })).toBeVisible();
  expect(screen.getByRole('button', { name: /create lesson/i })).toBeVisible();
});
