import { screen } from '@testing-library/react';
import { renderWithProviders } from '../../../../../../packages/legacy-shared/src/test/utils/renderWithProviders';
import { LearnerTranscriptScreen } from '../LearnerTranscriptScreen';

test('renders learner transcript', () => {
  renderWithProviders(<LearnerTranscriptScreen />);
  expect(screen.getByTestId('learner-transcript-screen')).toBeInTheDocument();
  expect(screen.getByText(/warm air rises at the equator/i)).toBeVisible();
});
