import { auth } from '../../../../packages/infrastructure/src/client/firebase';
import type { Course } from '../../../../packages/domain/src/course/courseModel';
import type { createCourseRepository } from '../../../../packages/infrastructure/src/course/courseRepository';

type Courses = Awaited<ReturnType<ReturnType<typeof createCourseRepository>['list']>>;

async function read(uid: string, path: string) {
  const user = auth.currentUser;
  if (!user || user.uid !== uid) throw new Error('Sign in to open your Studio courses.');
  const token = await user.getIdToken();
  let response: Response;
  try {
    response = await fetch(path, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000) });
  } catch (error) {
    if ((error as Error)?.name === 'TimeoutError' || (error as Error)?.name === 'AbortError')
      throw new Error('Studio took too long to respond. Please try again.');
    throw new Error('Studio could not connect. Check your connection and try again.');
  }
  const body = await response.json().catch(() => null);
  if (auth.currentUser?.uid !== uid) throw new Error('Your account changed. Reopen Studio to continue.');
  if (!response.ok) throw new Error(body?.message || 'Studio could not load your courses. Please try again.');
  if (!body) throw new Error('Studio returned an incomplete response. Please try again.');
  return body;
}

export async function listStudioCourses(uid: string): Promise<Courses> {
  const data = await read(uid, '/api/studio/courses');
  if (!Array.isArray(data.courses)) throw new Error('Studio could not load your course list. Please try again.');
  return data.courses;
}

export async function loadStudioCourse(uid: string, id: string): Promise<Course | null> {
  const data = await read(uid, `/api/studio/courses/${encodeURIComponent(id)}`);
  if (!data.course || data.course.id !== id || !Array.isArray(data.course.nodes))
    throw new Error('Studio could not load this course. Please try again.');
  return data.course;
}
