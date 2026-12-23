import { auth } from '../../../../packages/infrastructure/src/client/firebase';

export async function updateCourseLifecycle(courseId: string, action: 'archive' | 'restore' | 'delete') {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in to manage courses.');
  const response = await fetch('/api/studio/course-management', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + await user.getIdToken(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ courseId, action }),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.message || 'Course management is temporarily unavailable.');
  }
}
