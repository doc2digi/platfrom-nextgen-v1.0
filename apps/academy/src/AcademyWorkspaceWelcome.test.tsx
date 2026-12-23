import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { AcademyWorkspaceWelcome } from './AcademyWorkspaceWelcome';

test('studio welcome introduces the workspace and uses the existing sign-in action', () => {
  const signIn = vi.fn();
  render(<AcademyWorkspaceWelcome variant="studio" onSignIn={signIn} busy={false} error=""/>);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Your ideas.');
  expect(screen.getByRole('region', { name: /What you can do/ }).querySelectorAll('article')).toHaveLength(3);
  fireEvent.click(screen.getByRole('button', { name: /Sign in to open/ }));
  expect(signIn).toHaveBeenCalledOnce();
});

test('busy sign-in prevents duplicate requests and exposes a loading indicator', () => {
  const signIn = vi.fn();
  render(<AcademyWorkspaceWelcome variant="studio" onSignIn={signIn} busy error=""/>);
  const button = screen.getByRole('button', { name: /Opening sign-in/ });
  expect(button).toBeDisabled(); expect(button).toHaveAttribute('aria-busy', 'true');
  fireEvent.click(button); expect(signIn).not.toHaveBeenCalled();
});
