import { screen } from '@testing-library/react';
import { renderWithProviders } from '../../../../../../packages/legacy-shared/src/test/utils/renderWithProviders';
import { EditorTimelineScreen } from '../EditorTimelineScreen';

test('renders editor timeline view', () => {
  renderWithProviders(<EditorTimelineScreen />);
  expect(screen.getByTestId('editor-timeline-screen')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /add marker at current time/i })).toBeVisible();
});
