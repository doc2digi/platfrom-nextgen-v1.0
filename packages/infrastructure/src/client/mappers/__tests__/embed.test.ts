import { getEmbedCode, getLearnerUrl } from '../embed';

test('builds learner url and iframe embed code', () => {
  window.history.pushState({}, '', '/app/home');
  expect(getLearnerUrl('p-001')).toContain('/app/projects/p-001/learn');
  expect(getEmbedCode('p-001')).toContain('<iframe');
  expect(getEmbedCode('p-001')).toContain('/app/projects/p-001/learn');
});
