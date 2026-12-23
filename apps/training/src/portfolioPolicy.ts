import { link, text } from './policy.ts';

export function portfolioFields(input: Record<string, unknown>, publish: boolean) {
  return {
    title: text(input.title, 150, publish),
    author: text(input.author, 100, publish),
    role: text(input.role, 120, false),
    challenge: text(input.challenge, 3000, publish),
    contribution: text(input.contribution, 6000, publish),
    reflection: text(input.reflection, 4000, false),
    demo: link(input.demo ?? ''),
    repository: link(input.repository ?? ''),
  };
}

export type PortfolioDraft = ReturnType<typeof portfolioFields>;

export function linkedinShareUrl(publicUrl: string) {
  return 'https://www.linkedin.com/sharing/share-offsite/?url=' + encodeURIComponent(publicUrl);
}
