import type { ReactNode } from 'react';

export function AcademyCourseCatalogue({ discovery }: { discovery?: ReactNode }) {
  if (discovery) return <>{discovery}</>;
  return <main className="academy-catalog" aria-labelledby="academy-courses-title">
    <p className="academy-eyebrow">CogverseAI Academy</p>
    <h1 id="academy-courses-title">Your course library is empty</h1>
    <p>New courses will appear here after they are created and published.</p>
    <a className="academy-button" href="/app/studio">Open Course Authoring Studio</a>
  </main>;
}
