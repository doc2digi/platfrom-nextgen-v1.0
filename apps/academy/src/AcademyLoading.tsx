import { LoaderCircle } from 'lucide-react';

export function AcademyLoading({ label = 'Opening your workspace…' }: { label?: string }) {
  return <main className="academy-loading" role="status" aria-live="polite">
    <LoaderCircle className="academy-loading-icon" size={24} aria-hidden="true"/>
    <span>{label}</span>
  </main>;
}
