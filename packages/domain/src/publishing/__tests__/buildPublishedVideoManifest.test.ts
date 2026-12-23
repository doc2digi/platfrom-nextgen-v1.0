import { describe, expect, it } from 'vitest';
import type { InteractiveVideoProject } from '../../project/types';
import { buildPublishedVideoManifest } from '../buildPublishedVideoManifest';

function projectFixture(): InteractiveVideoProject {
  return {
    id: 'project-1',
    title: 'Security Awareness',
    description: 'Corporate security basics',
    videoUrl: 'https://example.com/security.mp4',
    videoType: 'direct',
    duration: 100,
    aspectRatio: '16:9',
    playbackRestrictions: {
      sequentialViewing: true,
    },
    publishing: {
      versionLabel: '1.2',
      completion: {
        requiredWatchPercent: 95,
        passingScorePercent: 80,
        requireRequiredInteractions: true,
        requirePassingScore: true,
      },
    },
    interactions: [
      {
        id: 'popup-1',
        type: 'popup-text',
        timestamp: 10,
        pauseVideo: false,
        x: 20,
        y: 20,
        title: 'Remember this',
        content: 'Important.',
      },
      {
        id: 'quiz-1',
        type: 'multiple-choice',
        timestamp: 30,
        pauseVideo: true,
        x: 50,
        y: 50,
        title: 'Knowledge check',
        question: 'Which is safer?',
        options: [
          { id: 'a', text: 'A', isCorrect: true },
          { id: 'b', text: 'B', isCorrect: false },
        ],
      },
    ],
    bookmarks: [],
    createdTimestamp: 1,
    updatedTimestamp: 2,
  };
}

it('publishes explicitly optional checkpoints without making them required', () => {
  const project=projectFixture();
  project.interactions[0].required=false;
  const manifest=buildPublishedVideoManifest(project);
  expect(manifest.scoring.requiredInteractionIds).toEqual(['quiz-1']);
});

it('rejects an invalid branching path before publishing', () => {
  const project=projectFixture();
  project.interactions[1].videoBranching={enabled:true,routes:[{id:'review',condition:'incorrect',action:'review',startTime:0,endTime:10,returnTime:31,retryInteractionId:'deleted-question'}]};
  expect(()=>buildPublishedVideoManifest(project)).toThrow(/Invalid video branch/);
});

it('preserves accessible media references and rejects unsafe media at publication',()=>{
  const project=projectFixture();
  const media={kind:'image' as const,url:'https://example.com/diagram.png',description:'A diagram of the lesson concept.'};
  project.interactions[1].media=media;
  expect(buildPublishedVideoManifest(project).interactions[1].payload.media).toEqual(media);
  project.interactions[1].media={...media,url:'javascript:alert(1)'};
  expect(()=>buildPublishedVideoManifest(project)).toThrow(/HTTPS/);
});

describe('buildPublishedVideoManifest', () => {
  it('normalizes authoring data into a stable publication contract', () => {
    const manifest = buildPublishedVideoManifest(projectFixture(), {
      publishedAt: 123456,
    });

    expect(manifest.schemaVersion).toBe('1.0.0');
    expect(manifest.project.versionLabel).toBe('1.2');
    expect(manifest.playback.sequentialViewing).toBe(true);
    expect(manifest.playback.maxPlaybackRate).toBe(1);
    expect(manifest.completion.requiredWatchPercent).toBe(95);
    expect(manifest.completion.passingScorePercent).toBe(80);

    expect(manifest.scoring.requiredInteractionIds).toEqual([
      'popup-1',
      'quiz-1',
    ]);

    expect(manifest.scoring.gradedInteractionIds).toEqual([
      'quiz-1',
    ]);

    expect(manifest.scoring.totalAvailablePoints).toBe(1);
  });

  it('turns off pass-score requirements when there are no graded interactions', () => {
    const project = projectFixture();
    project.interactions = [project.interactions[0]];

    const manifest = buildPublishedVideoManifest(project, {
      publishedAt: 123456,
    });

    expect(manifest.scoring.totalAvailablePoints).toBe(0);
    expect(manifest.completion.requirePassingScore).toBe(false);
  });
  it('rejects duplicate interaction ids before publishing', () => {
    const project = projectFixture();
    project.interactions = [
      project.interactions[1],
      { ...project.interactions[1] },
    ];

    expect(() =>
      buildPublishedVideoManifest(project, { publishedAt: 123456 }),
    ).toThrow(/duplicate interaction id/i);
  });
});
