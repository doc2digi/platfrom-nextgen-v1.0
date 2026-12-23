import { render, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { PublishedEmbedScreen } from '../PublishedEmbedScreen';

vi.mock('../../../../../../packages/legacy-shared/src/app/providers/AuthProvider', () => ({ useAuth: () => ({ user: null, isLoading: false }) }));
vi.mock('../../../../../../packages/legacy-shared/src/app/providers/RouterProvider', () => ({ useRouter: () => ({ navigate: vi.fn() }) }));

vi.mock('../../../../../../packages/infrastructure/src/client/deploymentService', () => ({
  getPublishedDeployment: vi.fn(),
  startDemoSession: vi.fn(() => new Promise(() => {})),
}));

test('keeps the demo loading state visible while its session is starting', () => {
  render(<PublishedEmbedScreen deploymentId="demo-deployment" demo />);

  expect(screen.getByText(/loading interactive lesson/i)).toBeVisible();
  expect(screen.queryByText(/lesson unavailable/i)).not.toBeInTheDocument();
});
