import { expect, test } from 'vitest';
import { DEFAULT_LESSON_THUMBNAIL, getProjectThumbnailUrl } from './helpers';

test('missing lesson thumbnails use the branded default while custom and YouTube covers are preserved', () => {
  const project = { videoType: 'direct' as const, videoUrl: 'https://example.com/lesson.mp4' };
  expect(getProjectThumbnailUrl(project)).toBe(DEFAULT_LESSON_THUMBNAIL);
  expect(getProjectThumbnailUrl({ ...project, thumbnailUrl: '  ' })).toBe(DEFAULT_LESSON_THUMBNAIL);
  expect(getProjectThumbnailUrl({ ...project, thumbnailUrl: 'https://example.com/cover.jpg' })).toBe('https://example.com/cover.jpg');
  expect(getProjectThumbnailUrl({ videoType: 'youtube', videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' })).toBe('https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg');
});
