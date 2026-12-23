import { beforeEach, expect, test, vi } from 'vitest';
const metadata = vi.hoisted(() => vi.fn());
vi.mock('../publicLessonRoutes', () => ({ publicLessonMetadata: metadata }));
import { renderLessonMetadata } from '../lessonPageMetadata';
const template = '<html><head><title>VLearn Studio</title></head><body><div id="root"></div><script src="/assets/app.js"></script></body></html>';
beforeEach(() => { vi.unstubAllEnvs(); metadata.mockReset(); metadata.mockResolvedValue({ title: 'Lesson <one>', description: 'Learn "safely" & well', image: '/lesson.jpg', author: 'Creator' }); });
test.each(['/embed/lesson', '/app/learn/lesson', '/app/org/learn/lesson'])('renders metadata before JavaScript on %s', async pathname => {
  const html = await renderLessonMetadata(pathname, 'https://example.com', template);
  expect(html).toContain('<title>Lesson &lt;one&gt; · VLearn</title>');
  expect(html.match(/<title>/g)).toHaveLength(1);
  expect(html).toContain('name="twitter:card" content="summary_large_image"');
  expect(html).toContain('property="og:image" content="https://example.com/lesson.jpg"');
  expect(html).toContain('Learn &quot;safely&quot; &amp; well');
  expect(html).toContain(`<link rel="canonical" href="https://example.com${pathname}"`);
  expect(html).toContain('<script src="/assets/app.js"></script>');
});
test('restricted lessons expose no metadata and unrelated routes do not query lessons', async () => {
  metadata.mockRejectedValue(new Error('Restricted lesson'));
  expect(await renderLessonMetadata('/embed/private', 'https://example.com', template)).toBe(template);
  metadata.mockClear();
  expect(await renderLessonMetadata('/app/projects', 'https://example.com', template)).toBe(template);
  expect(metadata).not.toHaveBeenCalled();
});
test('rejects unsafe image URLs and uses the raster fallback', async () => {
  metadata.mockResolvedValue({ title: 'Lesson', description: 'Description', image: 'javascript:alert(1)', author: 'Creator' });
  const html = await renderLessonMetadata('/embed/lesson', 'https://example.com', template);
  expect(html).toContain('https://example.com/vlearn-social-card.png');
  expect(html).not.toContain('javascript:');
});


test('serves browser HTML without waiting for metadata but preserves crawler previews', async () => {
  expect(await renderLessonMetadata('/embed/lesson', 'https://example.com', template, 'Mozilla/5.0 Chrome/130 Safari/537')).toBe(template);
  expect(metadata).not.toHaveBeenCalled();
  expect(await renderLessonMetadata('/embed/lesson', 'https://example.com', template, 'Mozilla/5.0 (compatible; Googlebot/2.1)')).toContain('property="og:title"');
  expect(metadata).toHaveBeenCalledTimes(1);
});
