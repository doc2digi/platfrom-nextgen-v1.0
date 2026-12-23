import type { PropsWithChildren } from 'react';

type AppScreenProps = PropsWithChildren<{
  eyebrow: string;
  title: string;
  description: string;
  testId?: string;
}>;

export function AppScreen({ eyebrow, title, description, testId, children }: AppScreenProps) {
  return (
    <section className="screen" data-testid={testId}>
      <header className="screen__hero stack">
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p className="muted">{description}</p>
      </header>
      {children}
    </section>
  );
}
