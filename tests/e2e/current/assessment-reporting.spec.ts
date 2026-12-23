import { expect, test } from '@playwright/test';

test('assessment summaries render before answers and support loading another page', async ({ page }) => {
  const summary = { attemptId: 'first', learnerName: 'Assessment Learner', learnerEmail: 'learner@example.test', lessonTitle: 'Assessment lesson', startedAt: 1000, submittedAt: 2000, durationSeconds: 1, score: 100, passed: true, expired: false, passingScorePercent: 70, certificate: null };
  let detailReads = 0;
  await page.route('**/api/admin/assessment-summaries*', route => {
    const more = new URL(route.request().url()).searchParams.has('cursor');
    return route.fulfill({ json: { attempts: [more ? { ...summary, attemptId: 'second', learnerName: 'Second Learner' } : summary], nextCursor: more ? null : 'next-page' } });
  });
  await page.route('**/api/admin/assessment-attempts/first', route => {
    detailReads++;
    return route.fulfill({ json: { attempt: { ...summary, questionResults: [{ questionId: 'q', question: 'Pick a color', response: 'blue', expectedAnswer: ['blue'], correct: true }] } } });
  });
  await page.goto('/app/assessments?e2e-fixture=1');
  await expect(page.getByRole('heading', { name: 'Assessment reporting' })).toBeVisible();
  // The existing development fixture supplies UI authority without a Firebase
  // session. Stub only token acquisition; every reporting request is intercepted.
  await page.evaluate(async () => {
    const modulePath = '/packages/infrastructure/src/client/firebase.ts';
    const { auth } = await import(modulePath);
    Object.defineProperty(auth, 'currentUser', { configurable: true, value: { uid: 'assessment-fixture', getIdToken: async () => 'assessment-fixture-token' } });
  });
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  const attempt = page.getByRole('button', { name: /Assessment Learner/ });
  await expect(attempt).toBeVisible();
  expect(detailReads).toBe(0);
  await expect(page.getByText('Learner: blue')).toHaveCount(0);
  await attempt.click();
  await expect(page.getByText('Learner: blue')).toBeVisible();
  expect(detailReads).toBe(1);
  await page.getByRole('button', { name: 'Load more assessments' }).click();
  await expect(page.getByRole('button', { name: /Second Learner/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Load more assessments' })).toHaveCount(0);
});
