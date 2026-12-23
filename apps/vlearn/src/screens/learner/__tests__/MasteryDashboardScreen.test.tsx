import { expect, test, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({ useAuth: () => ({ user: { uid: 'learner' }, accountAccess: { scope: 'individual' } }) }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/RouterProvider', () => ({ useRouter: () => ({ navigate: vi.fn() }) }));
const get = vi.hoisted(() => vi.fn());
vi.mock('../../../../../../packages/infrastructure/src/client/masteryService', () => ({ getLearnerMastery: get }));
import { MasteryDashboardScreen } from '../MasteryDashboardScreen';
test('dashboard explains empty progress and offers practice', async () => { get.mockResolvedValue({ lessons: [] }); render(<MasteryDashboardScreen />); expect(await screen.findByText('Start a lesson to see it here.')).toBeVisible(); expect(screen.getByRole('button', { name: 'Find a lesson to practise' })).toBeVisible(); });
test('changing the lesson shows only that lesson?s concept results', async () => {
  const concept = {key: 'fractions', concept: 'fractions', attempts: 2, correct: 1, accuracy: 50, status: 'developing', hintUses: 1, advancedCorrect: 0};
  get.mockResolvedValue({lessons: [
    {deploymentId: 'one', title: 'Fractions v1', concepts: [concept]},
    {deploymentId: 'two', title: 'Fractions v2', concepts: [{...concept, accuracy: 100, correct: 2}]},
  ]});
  render(<MasteryDashboardScreen />);
  const first = await screen.findByRole('button', {name: 'Fractions v1'});
  expect(screen.queryByLabelText('fractions accuracy')).not.toBeInTheDocument();
  fireEvent.click(first);
  expect(screen.getByLabelText('fractions accuracy')).toHaveAttribute('value', '50');
  fireEvent.click(screen.getByRole('button', {name: 'All lessons'}));
  fireEvent.click(screen.getByRole('button', {name: 'Fractions v2'}));
  expect(screen.getByLabelText('fractions accuracy')).toHaveAttribute('value', '100');
});
