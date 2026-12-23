import type { LearnerLibraryLesson } from '../../../infrastructure/src/client/learnerLibraryService';

export function LessonAssignmentSource({ lesson, className = '' }: { lesson: LearnerLibraryLesson; className?: string }) {
  const publisher = lesson.publisherName?.trim();
  const hasAssignment = Boolean(lesson.assigned || lesson.invited);
  if (!publisher && !hasAssignment) return null;
  const source = lesson.assignedByName?.trim();
  const knownSource = source && source !== 'Assignment source unavailable';
  return <p className={className}>
    {publisher && <span className="block">Published by {publisher}</span>}
    {hasAssignment && <span>{knownSource ? `${lesson.assigned ? 'Assigned' : 'Invited'} by ${source}` : lesson.assigned ? 'Assigned to you' : 'Shared with you by invitation'}{lesson.assignedAt ? ` · ${new Date(lesson.assignedAt).toLocaleDateString()}` : ''}</span>}
  </p>;
}
