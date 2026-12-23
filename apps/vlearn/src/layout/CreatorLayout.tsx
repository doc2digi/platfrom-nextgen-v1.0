import type { PropsWithChildren } from 'react';

export function CreatorLayout({ children }: PropsWithChildren) {
  return <div className="shell__content">{children}</div>;
}
