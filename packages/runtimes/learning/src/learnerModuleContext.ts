import { children, type Course, type CourseNode } from '../../../domain/src/course/courseModel';

export function learnerModuleContext(
  course: Pick<Course, 'id' | 'title' | 'nodes'> & Partial<Pick<Course, 'subject' | 'grade'>>,
  page: CourseNode,
) {
  const modules = children(course, course.id).filter(node => node.kind === 'module');
  const section = course.nodes.find(node => node.id === page.parentId && node.kind === 'section');
  const topic = course.nodes.find(node => node.id === section?.parentId && node.kind === 'topic');
  const index = modules.findIndex(node => node.id === topic?.parentId);
  if (index < 0) return undefined;
  return {
    courseTitle: course.title,
    moduleTitle: modules[index].title,
    moduleNumber: index + 1,
    moduleCount: modules.length,
    firstModuleTitle: modules[0].title,
    lastModuleTitle: modules[modules.length - 1].title,
    detail: [course.subject, course.grade && 'Grade ' + course.grade].filter(Boolean).join(' · '),
  };
}

export type LearnerModuleContext = NonNullable<ReturnType<typeof learnerModuleContext>>;
