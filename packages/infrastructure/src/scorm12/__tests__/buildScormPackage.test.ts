import { describe, expect, it } from 'vitest';
import type { PublishedVideoManifest } from '../../../../domain/src/publishing';
import { buildScorm12Package } from '../buildScormPackage';

const manifest = {
  schemaVersion: '1.0.0',
  manifestId: 'p1:1.0:1',
  publishedAt: 1,
  project: {
    id: 'p1',
    title: 'Security Awareness',
    description: '',
    versionLabel: '1.0',
  },
  media: {
    type: 'direct',
    url: 'https://cdn.example.com/video.mp4',
    duration: 60,
    aspectRatio: '16:9',
  },
  playback: {
    sequentialViewing: true,
    allowBackwardSeeking: true,
    maxPlaybackRate: 1,
  },
  completion: {
    requiredWatchPercent: 90,
    requireRequiredInteractions: true,
    passingScorePercent: 70,
    requirePassingScore: false,
  },
  interactions: [],
  scoring: {
    gradedInteractionIds: [],
    requiredInteractionIds: [],
    totalAvailablePoints: 0,
  },
} satisfies PublishedVideoManifest;

describe('buildScorm12Package', () => {
  it('rejects mismatched origins, embedded credentials and non-HTTP localhost URLs', () => {
    for (const options of [
      { embedUrl: 'https://studio.example.com/embed/lesson', embedOrigin: 'https://other.example.com' },
      { embedUrl: 'https://user:password@studio.example.com/embed/lesson' },
      { embedUrl: 'ftp://localhost/embed/lesson' },
    ]) expect(() => buildScorm12Package({ manifest, ...options })).toThrow();
  });
  it('creates a SCORM PIF with manifest at ZIP root', () => {
    const result = buildScorm12Package({
      manifest,
      embedUrl: 'https://studio.example.com/embed/deploy-1',
    });

    expect(Object.keys(result.files).sort()).toEqual([
      'imsmanifest.xml',
      'index.html',
      'manifest.json',
    ]);

    expect(result.files['imsmanifest.xml']).toContain(
      '<schemaversion>1.2</schemaversion>',
    );
    expect(result.files['imsmanifest.xml']).toContain(
      'adlcp:scormtype="sco"',
    );
    expect(result.files['index.html']).toContain(
      'cmi.core.lesson_status',
    );
    expect(result.bytes[0]).toBe(0x50);
    expect(result.bytes[1]).toBe(0x4b);
  });

  it('rejects insecure hosted runtime URLs', () => {
    expect(() =>
      buildScorm12Package({
        manifest,
        embedUrl: 'http://example.com/embed/deploy-1',
      }),
    ).toThrow(/HTTPS/);
  });
});
