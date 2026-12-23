import { LessonThumbnail } from '../../../../../packages/legacy-shared/src/components/LessonThumbnail';
import { getProjectThumbnailUrl } from '../../../../../packages/domain/src/shared/helpers';
import { useState } from 'react';
import { Bot, CheckCircle2, CircleHelp, Clock3, Code2, FileText, Link2, MessageSquare, MousePointer2, Play, Sparkles, StickyNote, X } from 'lucide-react';
import { useProjects } from '../../../../../packages/legacy-shared/src/app/providers/ProjectProvider';
import { projectRoutes, useRouter } from '../../../../../packages/legacy-shared/src/app/providers/RouterProvider';
import type { AnyInteraction, InteractionType } from '../../../../../packages/domain/src/project/types';

type AddInteractionTheme = 'light' | 'dark';
type InteractionChoice = {
  type: Exclude<InteractionType, 'bookmark'>;
  title: string;
  description: string;
  accent: 'blue' | 'teal' | 'green' | 'orange' | 'purple' | 'yellow';
  icon: typeof CircleHelp;
};

const currentPosition = 20;

const interactionChoices: InteractionChoice[] = [
  {
    type: 'multiple-choice',
    title: 'Quiz',
    description: 'Ask multiple-choice questions',
    accent: 'blue',
    icon: CircleHelp,
  },
  {
    type: 'fill-blank',
    title: 'Blanks',
    description: 'Fill in the blank questions',
    accent: 'teal',
    icon: FileText,
  },
  {
    type: 'true-false',
    title: 'True/False',
    description: 'Ask true or false questions',
    accent: 'green',
    icon: CheckCircle2,
  },
  {
    type: 'popup-text',
    title: 'Pop-up Note',
    description: 'Show a pop-up explanation',
    accent: 'orange',
    icon: MessageSquare,
  },
  {
    type: 'hotspot',
    title: 'Hotspot',
    description: 'Ask to click on the correct area',
    accent: 'purple',
    icon: MousePointer2,
  },
  {
    type: 'concept-check',
    title: 'Concept Check',
    description: 'Get AI-powered explanations',
    accent: 'blue',
    icon: Bot,
  },
  {
    type: 'code',
    title: 'Code Sandbox',
    description: 'Run and test code in the lesson',
    accent: 'teal',
    icon: Code2,
  },
  {
    type: 'sticky-note',
    title: 'Sticky Note',
    description: 'Add a personal note for learners',
    accent: 'yellow',
    icon: StickyNote,
  },
];

function formatTime(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = Math.floor(totalSeconds % 60);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function shortTitle(title: string) {
  return title.split(':')[0]?.trim() || title;
}

function createInteraction(choice: InteractionChoice, timestamp: number, index = 0): AnyInteraction {
  const id = `${choice.type}-${Date.now().toString(36)}-${index}`;
  const base = {
    id,
    type: choice.type,
    timestamp,
    pauseVideo: true,
    x: 50,
    y: 50,
    title: choice.title,
    duration: 8,
    displayStyle: 'overlay' as const,
  };

  switch (choice.type) {
    case 'multiple-choice':
      return {
        ...base,
        type: 'multiple-choice',
        question: 'Which idea should learners remember here?',
        options: [
          { id: `${id}-a`, text: 'The main concept', isCorrect: true, feedback: 'Exactly. This is the key takeaway.' },
          { id: `${id}-b`, text: 'A supporting detail', isCorrect: false, feedback: 'Close, but the moment is emphasizing the main concept.' },
        ],
        explanation: 'Use this checkpoint to reinforce the important idea at this timestamp.',
      };
    case 'fill-blank':
      return {
        ...base,
        type: 'fill-blank',
        question: 'Complete the key phrase from this part of the lesson.',
        templateText: 'The most important idea is ____.',
        correctAnswers: ['practice'],
      };
    case 'true-false':
      return {
        ...base,
        type: 'true-false',
        question: 'This moment introduces a new learning checkpoint.',
        isTrue: true,
        explanation: 'This interaction pauses the video so learners can confirm understanding.',
      };
    case 'popup-text':
      return {
        ...base,
        type: 'popup-text',
        content: 'Quick note: this is the moment to connect the concept back to the learner goal.',
      };
    case 'hotspot':
      return {
        ...base,
        type: 'hotspot',
        label: 'Find the focus area',
        content: 'Ask learners to tap the most important part of the frame.',
        icon: 'target',
      };
    case 'concept-check':
      return {
        ...base,
        type: 'concept-check',
        question: 'Explain the key idea from this part of the lesson.',
        promptHint: 'Help the learner understand the idea being introduced at this point in the video.',
        evaluationHint: 'The answer should identify the main idea and connect it to the lesson context.',
      };
    case 'code':
      return {
        ...base,
        type: 'code',
        codeSnippet: "console.log('Try the concept from this lesson');",
        codeLanguage: 'javascript',
        description: 'Let learners test the idea from this moment.',
      };
    case 'sticky-note':
    default:
      return {
        ...base,
        type: 'sticky-note',
        content: 'Remember to connect this moment with the learner objective.',
        color: 'yellow',
        authorName: 'Creator',
      };
  }
}

export function QuestionEditorScreen() {
  const { match, navigate } = useRouter();
  const { projects, selectedProjectId, setSelectedProjectId, updateProject } = useProjects();
  const [theme, setTheme] = useState<AddInteractionTheme>('light');
  const projectId = match.kind === 'editor' ? match.projectId : selectedProjectId;
  const project = projects.find((item) => item.id === projectId) ?? projects[0];

  if (!project) {
    return (
      <div className="p-8 text-center space-y-4">
        <p className="text-sm text-slate-400">No project selected.</p>
        <button
          type="button"
          className="px-4 py-2 rounded-xl bg-orange-500 text-white text-xs font-bold"
          onClick={() => navigate('/app/projects')}
        >
          Return to Projects
        </button>
      </div>
    );
  }

  const goBack = () => navigate(projectRoutes.editTimeline(project.id));

  const addInteractions = (interactions: AnyInteraction[]) => {
    updateProject(project.id, (current) => ({
      ...current,
      interactions: [...current.interactions, ...interactions],
      updatedTimestamp: Date.now(),
    }));
    setSelectedProjectId(project.id);
    navigate(projectRoutes.editTimeline(project.id));
  };

  const addManualInteraction = (choice: InteractionChoice) => {
    addInteractions([createInteraction(choice, currentPosition)]);
  };

  const generateRecommendations = () => {
    navigate(projectRoutes.editAiSetup(project.id));
  };

  return (
    <section className={`add-interaction add-interaction--${theme}`} data-testid="question-editor-screen">
      <main className="add-interaction__shell">
        <div className="add-interaction__titlebar">
          <div>
            <h2>{shortTitle(project.title)}</h2>
          </div>
          <div className="add-interaction__title-actions">
            <button className="add-interaction__status-pill" type="button">
              <Link2 />
              Saved
            </button>
            <div className="add-interaction__mode-switch" role="tablist" aria-label="Project mode">
              <button className="is-active" type="button">
                Editor
              </button>
              <button type="button" onClick={() => navigate(projectRoutes.learn(project.id))}>
                Learner
              </button>
            </div>
          </div>
        </div>

        <section className="add-interaction__panel" aria-label="Add interaction">
          <button className="add-interaction__close" type="button" onClick={goBack} aria-label="Close">
            <X />
          </button>
          <h2>Add interaction</h2>

          <div className="add-interaction__content">
            <article className="add-interaction__project-card">
              <div className="add-interaction__thumb">
                <LessonThumbnail src={getProjectThumbnailUrl(project)} title={project.title} />
                <span>
                  <Play fill="currentColor" />
                </span>
              </div>
              <div className="add-interaction__project-copy">
                <h3>{shortTitle(project.title)}</h3>
                <div className="add-interaction__time-row">
                  <span>
                    <Clock3 />
                    Current position
                  </span>
                  <strong>{formatTime(currentPosition)}</strong>
                </div>
              </div>
            </article>

            <div className="add-interaction__builder">
              <article className="add-interaction__ai-card">
                <div className="add-interaction__ai-copy">
                  <span className="add-interaction__ai-icon">
                    <Sparkles />
                  </span>
                  <div>
                    <h3>Create with AI</h3>
                    <p>Let AI suggest interactions based on this moment in the video.</p>
                  </div>
                </div>
                <div className="add-interaction__ai-actions">
                  <button className="add-interaction__primary-btn" type="button" onClick={generateRecommendations}>
                    Generate recommendations
                  </button>
                  <button className="add-interaction__secondary-btn" type="button" onClick={generateRecommendations}>
                    Generate at current timestamp
                  </button>
                </div>
                <p className="add-interaction__credit-note">Uses about 3 credits</p>
              </article>

              <section className="add-interaction__manual">
                <h3>Add manually</h3>
                <div className="add-interaction__choice-grid">
                  {interactionChoices.map((choice) => {
                    const Icon = choice.icon;
                    return (
                      <button className="add-interaction__choice-card" data-accent={choice.accent} key={choice.type} type="button" onClick={() => addManualInteraction(choice)}>
                        <span className="add-interaction__choice-icon">
                          <Icon />
                        </span>
                        <span>
                          <strong>{choice.title}</strong>
                          <small>{choice.description}</small>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              <p className="add-interaction__editable-note">
                <Sparkles />
                Everything stays editable.
              </p>
            </div>
          </div>
        </section>
      </main>
    </section>
  );
}
