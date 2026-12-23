import { renderHook } from '@testing-library/react';
import type { PropsWithChildren } from 'react';
import { RouterProvider, projectRoutes, useRouter } from '../RouterProvider';

function wrapper({ children }: PropsWithChildren) {
  return <RouterProvider>{children}</RouterProvider>;
}

test('recognizes the dedicated Academy setup route', () => {
  window.history.pushState({}, '', '/setup');
  const { result } = renderHook(() => useRouter(), { wrapper });
  expect(result.current.match).toEqual({ kind: 'auth', route: '/setup' });
});

test('recognizes the Academy course catalogue route', () => {
  window.history.pushState({}, '', '/app/courses');
  const { result } = renderHook(() => useRouter(), { wrapper });
  expect(result.current.match).toEqual({ kind: 'creator-static', route: '/app/courses' });
});

test.each(['/app/content-manager-v2', '/app/curriculum-settings', '/admin/platform/content', '/admin/platform/content-v2', '/admin/platform/curriculum-settings'])('retired authoring route is no longer recognized: %s', (path) => {
  window.history.pushState({}, '', path);
  const { result } = renderHook(() => useRouter(), { wrapper });
  expect(result.current.match.kind).toBe('unknown');
});
test.each(['/app/learn/deployment-one', '/app/org/learn/deployment-one'])('recognizes lesson inside learner app: %s', (path) => {
  window.history.pushState({}, '', path);
  const { result } = renderHook(() => useRouter(), { wrapper });
  expect(result.current.match).toEqual({ kind: 'learner-lesson', route: path, deploymentId: 'deployment-one' });
});

test.each(['/dashboard', '/app/org/home', '/app/org/learn', '/app/org/support', '/app/learning-activity', '/app/org/learning-activity'])('recognizes static workspace entry route %s', (path) => {
  window.history.pushState({}, '', path);
  const { result } = renderHook(() => useRouter(), { wrapper });
  expect(result.current.match).toEqual({ kind: 'creator-static', route: path });
});

test('parses dynamic project route and exposes project id', () => {
  window.history.pushState({}, '', projectRoutes.editTimeline('p-009'));
  const { result } = renderHook(() => useRouter(), { wrapper });
  expect(result.current.match.kind).toBe('editor');
  if (result.current.match.kind === 'editor') {
    expect(result.current.match.projectId).toBe('p-009');
    expect(result.current.match.section).toBe('timeline');
  }
});

test('parses a public invite token route', () => {
  window.history.pushState({}, '', '/invite/opaque-token');
  const { result } = renderHook(() => useRouter(), { wrapper });
  expect(result.current.match.kind).toBe('invite');
  if (result.current.match.kind === 'invite') {
    expect(result.current.match.token).toBe('opaque-token');
  }
});
