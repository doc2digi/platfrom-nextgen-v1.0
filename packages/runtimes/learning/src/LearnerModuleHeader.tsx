import type { LearnerModuleContext } from './learnerModuleContext';
import './learnerModuleHeader.css';

export function LearnerModuleHeader({ context }: { context: LearnerModuleContext }) {
  const { courseTitle, moduleTitle, moduleNumber, moduleCount, detail, firstModuleTitle, lastModuleTitle } = context;
  return <section className="cv-learner-module" aria-label="Course and module">
    <p className="cv-learner-course-name">{courseTitle}</p>
    {moduleTitle && <p className="cv-learner-module-name">Module {moduleNumber} — {moduleTitle}</p>}
    <div className="cv-learner-module-meta">
      <span>Module {moduleNumber} of {moduleCount}</span>
      {detail && <p>{detail}</p>}
    </div>
    <div className="cv-learner-module-track" aria-hidden="true">
      {Array.from({ length: moduleCount }, (_, index) =>
        <span key={index} data-position={index + 1 === moduleNumber ? 'current' : index + 1 < moduleNumber ? 'earlier' : 'later'}/>)}
    </div>
    {moduleCount > 1 && <div className="cv-learner-module-ends" aria-hidden="true">
      <span>{firstModuleTitle}</span><span>{lastModuleTitle}</span>
    </div>}
  </section>;
}
