import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
const navigation = vi.hoisted(() => vi.fn());
vi.mock('../../../packages/legacy-shared/src/app/providers/RouterProvider', () => ({ useRouter: () => ({ navigate: navigation }) }));
import { AcademyMarketingHome } from './AcademyMarketingHome';

test('AI education marketing distinguishes current learning from planned courses', () => {
  render(<AcademyMarketingHome/>);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Understand AI.');
  expect(screen.getByText(/These dedicated AI courses are coming soon/)).toBeVisible();
  expect(screen.getByRole('link', { name: 'Explore Python Lab' })).toHaveAttribute('href', '/app/python-lab');
  expect(screen.getByRole('link', { name: 'Join Academy' })).toHaveAttribute('href', '/auth/register');
  fireEvent.click(screen.getByRole('link', { name: 'Explore courses' }));
  expect(navigation).toHaveBeenCalledWith('/app/courses');
});

test('the thinking exercise reveals useful verification questions without a network call', () => {
  render(<AcademyMarketingHome/>);
  const button = screen.getByRole('button', { name: 'Explore the questions' });
  expect(button).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(button);
  expect(screen.getByText('What evidence supports this answer?')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Hide the questions' })).toHaveAttribute('aria-expanded', 'true');
});
