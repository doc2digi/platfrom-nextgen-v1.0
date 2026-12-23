import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { buildAccountAccess } from '../../../packages/domain/src/auth/accountAccess';
import { AcademyNavigation } from './AcademyNavigation';
import { AcademyLoading } from './AcademyLoading';

const state = vi.hoisted(() => ({ navigate: vi.fn() }));
vi.mock('../../../packages/legacy-shared/src/app/providers/RouterProvider', () => ({ useRouter: () => ({ navigate: state.navigate }) }));
const props = { route: '/dashboard', signedIn: true, workspace: true,
  access: buildAccountAccess({ role: 'individual_learner', persona: 'student' }), busy: false, onAuth: vi.fn() };
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(() => vi.unstubAllGlobals());

test('workspace starts collapsed, can expand and hide, and resets closed on sign-in', () => {
  const view = render(<AcademyNavigation {...props}/>);
  expect(screen.getByRole('button', { name: 'Show navigation menu' })).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(screen.getByRole('button', { name: 'Show navigation menu' }));
  expect(screen.getByRole('button', { name: 'Hide navigation menu' })).toHaveAttribute('aria-expanded', 'true');
  view.rerender(<AcademyNavigation {...props} signedIn={false} workspace={false}/>);
  view.rerender(<AcademyNavigation {...props}/>);
  expect(screen.getByRole('button', { name: 'Show navigation menu' })).toBeInTheDocument();
});

test('workspace links navigate within the app instead of reloading the document', () => {
  render(<AcademyNavigation {...props}/>);
  fireEvent.click(screen.getByRole('link', { name: 'Python Lab' }));
  expect(state.navigate).toHaveBeenCalledWith('/app/python-lab');
});

test('public header groups learning links and preserves the sign-in button', () => {
  render(<AcademyNavigation {...props} route="/" signedIn={false} workspace={false}/>);
  expect(screen.getByRole('button', { name: 'Sign in' })).toHaveClass('academy-button');
  fireEvent.click(screen.getByText('Practice', { selector: 'summary' }));
  expect(screen.getByRole('link', { name: 'Python Lab' })).toBeVisible();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.getByText('Practice', { selector: 'summary' }).parentElement).not.toHaveAttribute('open');
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(props.onAuth).toHaveBeenCalledOnce();
});

test('tablet/mobile navigation opens a drawer, closes on Escape and restores focus', () => {
  render(<AcademyNavigation {...props}/>);
  const trigger = screen.getByRole('button', { name: 'Open navigation menu' });
  trigger.focus(); fireEvent.click(trigger);
  const drawer = screen.getByRole('dialog', { name: 'Academy navigation menu' });
  expect(within(drawer).getByRole('link', { name: 'Python Lab' })).toBeInTheDocument();
  expect(document.body.style.overflow).toBe('hidden');
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(document.body.style.overflow).not.toBe('hidden');
  expect(trigger).toHaveFocus();
});

test('pending sign-in replaces the navigation button with a single signing status', () => {
  const view = render(<AcademyNavigation {...props} signedIn={false} busy/>);
  const status = screen.getByRole('status');
  expect(status).toHaveTextContent('Signing…');
  expect(status.querySelector('.academy-loading-icon')).not.toBeNull();
  expect(screen.queryByRole('button', { name: /sign/i })).not.toBeInTheDocument();
  view.rerender(<AcademyNavigation {...props} signedIn={false}/>);
  expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled();
});

test('page loading displays an accessible spinner and status text', () => {
  render(<AcademyLoading label="Preparing your Academy workspace…"/>);
  expect(screen.getByRole('status')).toHaveTextContent('Preparing your Academy workspace');
  expect(screen.getByRole('status').querySelector('.academy-loading-icon')).not.toBeNull();
});
