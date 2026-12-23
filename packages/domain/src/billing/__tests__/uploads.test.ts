import { describe, expect, test } from 'vitest';
import { uploadLimits, validateVideoUpload } from '../uploads';

describe('video upload subscription boundaries', () => {
  test('free cannot upload even a tiny file', () => {
    expect(() => validateVideoUpload('free', 1, 'video/mp4', 0)).toThrow('VIDEO_UPLOAD_REQUIRES_SUBSCRIPTION');
  });
  test.each(['creator', 'academy', 'organisation'] as const)('%s accepts the exact boundary and rejects a byte over', plan => {
    const { maxFileBytes, storageBytes } = uploadLimits[plan];
    expect(validateVideoUpload(plan, maxFileBytes, 'video/mp4', storageBytes - maxFileBytes)).toEqual(uploadLimits[plan]);
    expect(() => validateVideoUpload(plan, maxFileBytes + 1, 'video/mp4', 0)).toThrow('VIDEO_UPLOAD_SIZE');
    expect(() => validateVideoUpload(plan, maxFileBytes, 'video/mp4', storageBytes - maxFileBytes + 1)).toThrow('VIDEO_STORAGE_LIMIT');
  });
  test.each([0, -1, 1.5, NaN, Infinity, '100'])('rejects invalid size %s', size => {
    expect(() => validateVideoUpload('creator', size as number, 'video/mp4', 0)).toThrow('VIDEO_UPLOAD_SIZE');
  });
  test('only supported video types are accepted', () => {
    expect(() => validateVideoUpload('creator', 100, 'text/html', 0)).toThrow('VIDEO_UPLOAD_TYPE');
    expect(validateVideoUpload('creator', 100, 'video/webm', 0)).toBe(uploadLimits.creator);
  });
});
