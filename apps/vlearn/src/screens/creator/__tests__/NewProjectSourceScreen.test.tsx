import { fireEvent, screen } from '@testing-library/react';
import { renderWithProviders } from '../../../../../../packages/legacy-shared/src/test/utils/renderWithProviders';
import { NewProjectSourceScreen } from '../NewProjectSourceScreen';

test('shows a single lesson setup form with the selected source', () => {
  renderWithProviders(<NewProjectSourceScreen />);
  expect(screen.getByTestId('new-project-source-screen')).toBeInTheDocument();
  expect(screen.getByLabelText(/youtube video url/i)).toBeVisible();
  expect(screen.getByLabelText(/lesson title/i)).toBeVisible();
  expect(screen.getByRole('button', { name: /create lesson/i })).toBeVisible();
  expect(screen.queryByRole('button', { name: /continue to details/i })).not.toBeInTheDocument();
});

test('validates the whole lesson form and can switch the selected source', () => {
  renderWithProviders(<NewProjectSourceScreen />);
  fireEvent.click(screen.getByRole('button', { name: /create lesson/i }));
  expect(screen.getByText(/enter a valid youtube link/i)).toBeVisible();
  expect(screen.getByText(/add a title with at least two characters/i)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: /switch to hosted video/i }));
  expect(screen.getByLabelText(/direct video url/i)).toBeVisible();
  expect(screen.queryByText(/enter a valid youtube link/i)).not.toBeInTheDocument();
});
