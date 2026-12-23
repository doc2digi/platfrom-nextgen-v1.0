import { screen } from '@testing-library/react';
import { renderWithProviders } from '../../../../../../packages/legacy-shared/src/test/utils/renderWithProviders';
import { EditorChaptersScreen } from '../EditorChaptersScreen';

test('renders editor chapters view', () => {
  renderWithProviders(<EditorChaptersScreen />);
  expect(screen.getByTestId('editor-chapters-screen')).toBeInTheDocument();
  expect(screen.getByText(/wind belts/i)).toBeVisible();
});
