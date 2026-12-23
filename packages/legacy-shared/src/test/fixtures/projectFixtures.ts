import type { InteractiveVideoProject } from '../../../../domain/src/project/types';

export function createTestProject(overrides: Partial<InteractiveVideoProject> = {}): InteractiveVideoProject {
  return {
    id: 'test-project-001',
    title: 'Test Project',
    description: 'A project fixture used only by automated tests.',
    videoUrl: 'https://vjs.zencdn.net/v/oceans.mp4',
    videoType: 'direct',
    duration: 46,
    transcript: [
      { id: 'tr-test-1', startTime: 0, endTime: 10, text: 'Test transcript segment.' },
    ],
    bookmarks: [
      { id: 'bookmark-test-1', timestamp: 0, label: 'Intro' },
    ],
    notes: [
      {
        id: 'note-test-1',
        timestamp: 3,
        text: 'Test note.',
        tag: 'concept',
        color: 'blue',
        createdAt: 1718000000000,
      },
    ],
    interactions: [
      {
        id: 'interaction-test-1',
        type: 'multiple-choice',
        timestamp: 12,
        duration: 10,
        pauseVideo: true,
        x: 12,
        y: 8,
        title: 'Test Checkpoint',
        question: 'Which option is correct?',
        allowMultiple: false,
        options: [
          { id: 'option-test-1', text: 'Correct option', isCorrect: true, feedback: 'Correct.' },
          { id: 'option-test-2', text: 'Incorrect option', isCorrect: false, feedback: 'Try again.' },
        ],
        explanation: 'Test explanation.',
        displayStyle: 'poster',
      },
    ],
    createdTimestamp: 1718000000000,
    updatedTimestamp: 1718000000,
    publishing: {
      versionLabel: '1.0',
      completion: { requiredWatchPercent: 0, requireRequiredInteractions: false, passingScorePercent: 70, requirePassingScore: false },
    },
    ...overrides,
  };
}
