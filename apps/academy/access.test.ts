import express from 'express';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import type { Server } from 'node:http';
import { ACCOUNT_ROLES, buildAccountAccess } from '../../packages/domain/src/auth/accountAccess';
vi.mock('../../packages/infrastructure/src/server/firebaseRuntime', () => ({ adminFirestore: {} }));
vi.mock('../../packages/infrastructure/src/server/rbacMiddleware', () => ({
  authenticateServerUser: (req: any, res: any, next: () => void) => {
    const role = req.headers['test-role'];
    if (!role) return res.sendStatus(401);
    req.user = { uid: 'actor', role, orgId: 'school' };
    req.accountResolution = { role, orgId: 'school' };
    next();
  },
}));
import { registerAcademyAccess, registerAcademyStudioAccess } from './access';
import { registerAcademyInvitations } from './invitations';
import { registerCourseInteractionAssessment } from './courseInteractionAssessment';
let server: Server;
let base: string;
beforeAll(async () => {
  const app = express();
  app.use(express.json());
  registerAcademyAccess(app);
  registerAcademyInvitations(app);
  registerAcademyStudioAccess(app);
  registerCourseInteractionAssessment(app);
  app.use('/api/studio', (_req, res) => res.json({ reached: true }));
  await new Promise<void>(resolve => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(async () => { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); });
const request = (path: string, role?: string, method = 'POST', action?: string) => fetch(base + path, {
  method, headers: { ...(role && { 'test-role': role }), ...(action && { 'Content-Type': 'application/json' }) },
  ...(action && { body: JSON.stringify({ action }) }),
});

test('all Studio endpoints require server authentication', async () => {
  expect((await request('/api/studio/assistant')).status).toBe(401);
  expect((await request('/api/studio/capsules', undefined, 'POST', 'view')).status).toBe(401);
  expect((await request('/api/course-interactions/grade', undefined, 'POST', 'status')).status).toBe(401);
});
test.each(['individual_learner', 'organization_learner'])('%s can use published players but cannot author from the same endpoints', async role => {
  for (const [path, allowed] of [
    ['/api/studio/capsules', ['view', 'complete']],
  ] as const) {
    for (const action of allowed) expect((await request(path, role, 'POST', action)).status).toBe(200);
    for (const action of ['get', 'list', 'save', 'publish', 'unpublish', 'View'])
      expect((await request(path, role, 'POST', action)).status).toBe(403);
    expect((await request(path + '?action=view', role, 'GET')).status).toBe(403);
    expect((await request(path + '?action=view', role)).status).toBe(403);
  }
});
test('organization creation and invitation acceptance require verified server authentication', async () => {
  for (const path of ['/api/academy-organizations', '/api/academy-invitations/inspect', '/api/academy-invitations/accept']) {
    expect((await request(path)).status).toBe(401);
  }
});
test.each(ACCOUNT_ROLES)('%s receives precisely its VLearn author permissions', async role => {
  const permissions = buildAccountAccess({ role, orgId: role.startsWith('organization_') ? 'school' : undefined }).permissions;
  expect((await request('/api/studio/assistant', role)).status).toBe(permissions.canEditLessons ? 200 : 403);
  expect((await request('/api/studio/course-management', role)).status).toBe(permissions.canDeleteLessons ? 200 : 403);
  expect((await request('/api/studio/courses', role, 'GET')).status).toBe(permissions.canEditLessons ? 200 : 403);
  expect((await request('/api/studio/courses/course', role, 'GET')).status).toBe(permissions.canEditLessons ? 200 : 403);
  expect((await request('/api/studio/page-share', role)).status).toBe(permissions.canInviteLearners ? 200 : 403);
  expect((await request('/api/studio/page-share?view=1', role, 'GET')).status).toBe(200);
  expect((await request('/api/studio/assessment', role)).status).toBe(200);
});
test.each(['individual_creator', 'individual_learner', 'organization_creator', 'organization_learner'])('%s cannot read the access directory or modify roles', async role => {
  expect((await request('/api/academy-access', role, 'GET')).status).toBe(403);
  expect((await request('/api/academy-access/users/other', role)).status).toBe(403);
  expect((await request('/api/academy-access/organizations', role)).status).toBe(403);
});
test.each(['platform_support', 'organization_support'])('%s cannot assign roles', async role => {
  expect((await request('/api/academy-access/users/other', role)).status).toBe(403);
});
