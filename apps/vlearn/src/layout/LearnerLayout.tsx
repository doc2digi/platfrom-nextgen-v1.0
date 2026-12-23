import type { PropsWithChildren } from 'react';

export function LearnerLayout({ children }: PropsWithChildren) {
  return <div className="shell__content">{children}</div>;
}
