import { screen } from '@testing-library/react';
import { renderWithProviders } from '../../../../../../packages/legacy-shared/src/test/utils/renderWithProviders';
import { createTestProject } from '../../../../../../packages/legacy-shared/src/test/fixtures/projectFixtures';
import { QuestionEditorScreen } from '../QuestionEditorScreen';

test('renders add interaction choices', () => {
  renderWithProviders(<QuestionEditorScreen />, { projects: [createTestProject()] });
  expect(screen.getByTestId('question-editor-screen')).toBeInTheDocument();
  expect(screen.getAllByText(/add interaction/i)[0]).toBeVisible();
  expect(screen.getByRole('button', { name: /generate recommendations/i })).toBeVisible();
  expect(screen.getByRole('button', { name: /quiz/i })).toBeVisible();
});
