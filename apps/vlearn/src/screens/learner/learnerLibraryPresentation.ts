import type { LearnerLibraryLesson } from '../../../../../packages/infrastructure/src/client/learnerLibraryService';

export type LessonState = 'new' | 'active' | 'review' | 'completed';
export function lessonState(lesson: LearnerLibraryLesson): LessonState {
  const status = lesson.status?.toLowerCase().replaceAll(' ', '_');
  if (status === 'passed' || status === 'completed') return 'completed';
  if (status === 'needs_review') return 'review';
  return lesson.sessionId ? 'active' : 'new';
}
export const stateLabels: Record<LessonState, string> = { new: 'Not started', active: 'In progress', review: 'Needs review', completed: 'Completed' };
export function lessonAction(lesson: LearnerLibraryLesson) {
  return ({ new: 'Start lesson', active: 'Continue lesson', review: 'Review lesson', completed: 'Revisit lesson' })[lessonState(lesson)];
}
export function durationLabel(seconds: number) {
  if (!Number.isFinite(seconds) || seconds <= 0) return 'Self-paced';
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return minutes >= 60 ? `${Math.floor(minutes / 60)}h${minutes % 60 ? ` ${minutes % 60}m` : ''}` : `${minutes} min`;
}
export function watchPercent(lesson: LearnerLibraryLesson) {
  return typeof lesson.watchPercent === 'number' && Number.isFinite(lesson.watchPercent) ? Math.max(0, Math.min(100, Math.round(lesson.watchPercent))) : null;
}
export function sourceLabel(lesson: LearnerLibraryLesson) {
  return lesson.visibility === 'organization' ? 'Your organization' : lesson.visibility === 'invite_only' ? 'Invited lesson' : 'Open library';
}
