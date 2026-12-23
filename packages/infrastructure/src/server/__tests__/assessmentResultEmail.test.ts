import { afterEach, expect, test, vi } from 'vitest';
import { assessmentResultEmail, sendEmail } from '../emailTemplates';

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

test('assessment email includes authoritative result, escapes lesson text, and CCs creator', async () => {
  vi.stubEnv('RESEND_API_KEY', 'test-key');
  vi.stubEnv('RESEND_FROM_EMAIL', 'results@example.com');
  const fetchMock = vi.fn().mockResolvedValue({ ok: true });
  vi.stubGlobal('fetch', fetchMock);
  const message = assessmentResultEmail({ lessonTitle: '<Lesson>', learnerName: 'Learner', score: 80, passed: true, pointsEarned: 8, pointsPossible: 10 });
  expect(message.html).toContain('&lt;Lesson&gt;');
  expect(message.text).toContain('Passed: 80% (8/10 points)');
  await sendEmail({ ...message, to: 'learner@example.com', cc: 'creator@example.com', idempotencyKey: 'assessment-result-attempt' });
  const request = fetchMock.mock.calls[0][1];
  expect(JSON.parse(request.body)).toMatchObject({ to: ['learner@example.com'], cc: ['creator@example.com'] });
  expect(request.headers['Idempotency-Key']).toBe('assessment-result-attempt');
});
