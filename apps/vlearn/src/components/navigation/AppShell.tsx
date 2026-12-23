import type { PropsWithChildren } from 'react';
import { RoleSidebar } from './RoleSidebar';

export function AppShell({ children }: PropsWithChildren) {
  return <div className="auth-shell" data-testid="auth-shell"><div className="flex min-h-screen flex-wrap"><RoleSidebar /><main className="auth-shell__main min-w-0 flex-1">{children}</main></div></div>;
}
