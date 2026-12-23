import { getFirestore } from 'firebase/firestore';
import { firebaseApp } from '@cogverse/firebase';
import { createCourseRepository } from '../../../../packages/infrastructure/src/course/courseRepository';
import { listStudioCourses, loadStudioCourse } from './courseReads';

export const studioRepository = () => ({
  ...createCourseRepository(getFirestore(firebaseApp, 'academy')),
  list: listStudioCourses,
  load: loadStudioCourse,
});
