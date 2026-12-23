import type { PropsWithChildren } from 'react';

export function PublicLayout({ children }: PropsWithChildren) {
  return <div className="shell shell-public">{children}</div>;
}
