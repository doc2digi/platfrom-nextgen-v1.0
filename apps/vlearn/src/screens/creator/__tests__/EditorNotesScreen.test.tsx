import { screen } from '@testing-library/react';
import { renderWithProviders } from '../../../../../../packages/legacy-shared/src/test/utils/renderWithProviders';
import { EditorNotesScreen } from '../EditorNotesScreen';

test('renders editor notes view', () => {
  renderWithProviders(<EditorNotesScreen />);
  expect(screen.getByTestId('editor-notes-screen')).toBeInTheDocument();
  expect(screen.getByPlaceholderText(/add a note tied to the current time/i)).toBeVisible();
});
