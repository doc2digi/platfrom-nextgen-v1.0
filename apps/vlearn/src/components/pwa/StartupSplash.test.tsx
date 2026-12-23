import { act, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { StartupSplash } from './StartupSplash';

afterEach(() => vi.useRealTimers());
test('saved-session restoration explains progress and a longer wait accessibly', () => {
  vi.useFakeTimers();
  render(<StartupSplash signingIn />);
  expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true');
  expect(screen.getByText(/Restoring your saved session/)).toBeVisible();
  act(() => vi.advanceTimersByTime(8000));
  expect(screen.getByText(/Still signing you in/)).toBeVisible();
});
