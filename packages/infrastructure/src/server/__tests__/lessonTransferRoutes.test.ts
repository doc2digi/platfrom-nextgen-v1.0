import { expect, test, vi } from 'vitest';
vi.mock('../firebaseRuntime', () => ({ adminFirestore: {} }));
vi.mock('../rbacMiddleware', () => ({ authenticateServerUser: vi.fn(), requireRole: vi.fn(() => vi.fn()) }));
vi.mock('../publishedLessonSharing', () => ({ assertCanSharePublishedLesson: vi.fn() }));
vi.mock('../organizationAccess', () => ({ resolveActiveOrganizationMembership: vi.fn() }));
import { lessonContent, registerLessonTransferRoutes } from '../lessonTransferRoutes';
import { requireRole } from '../rbacMiddleware';
const lesson = { title: 'Test', description: '', videoUrl: 'https://example.com/video.mp4', videoType: 'direct', duration: 10, interactions: [], bookmarks: [] };
test('export excludes identity, assignments, publication state and unknown fields', () => {
  expect(lessonContent({ ...lesson, creatorId: 'secret', orgId: 'other', id: 'old', learners: ['secret'], templateMeta: {} })).toEqual(lesson);
});
test.each([null, {}, { ...lesson, duration: -1 }, { ...lesson, interactions: [{}] }, { ...lesson, notes: {} }, { ...lesson, description: 'x'.repeat(900_000) }])('rejects invalid or oversized content', value => {
  expect(() => lessonContent(value)).toThrow();
});
test('both endpoints require admin or creator roles; learner, guest and support excluded', () => {
  const get = vi.fn(), post = vi.fn();
  registerLessonTransferRoutes({ get, post } as any);
  expect(requireRole).toHaveBeenCalledWith('platform_admin', 'organization_admin', 'organization_creator', 'individual_creator');
  expect(get).toHaveBeenCalledOnce(); expect(post).toHaveBeenCalledOnce();
});
