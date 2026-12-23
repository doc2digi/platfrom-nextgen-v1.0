import { lessonPage } from '../../packages/infrastructure/src/server/netlifyLessonPage';
export default (request: Request) => lessonPage(request, 'dist/index.html');
