import type { RuntimeCommand, RuntimeEvent } from '../../../../contracts/learningRuntime';
import type { Animation } from '../../../animation/src/engine';
import { numberIn, record } from './registry';

type Notify = (event?: RuntimeEvent) => void;
export interface Clock {
  now(): number;
  schedule(callback: () => void): number;
  cancel(id: number): void;
}

export function animationFrame(animation: Animation, position: number) {
  let offset = 0;
  for (const [index, scene] of animation.scenes.entries()) {
    if (position < offset + scene.duration || index === animation.scenes.length - 1) {
      return { scene, time: Math.min(scene.duration, position - offset) };
    }
    offset += scene.duration;
  }
  throw Error('Animation has no scenes.');
}

export function animationDriver(animation: Animation, clock: Clock, notify: Notify) {
  const duration = animation.scenes.reduce((sum, scene) => sum + scene.duration, 0);
  let position = 0, speed = 1, playing = false, frame: number | undefined;
  let anchor = 0, startedAt = 0, lastReported = 0, completed = false;
  const chapter = () => animation.chapters?.reduce<string | undefined>(
    (title, item) => item.at <= position ? item.title : title, undefined,
  ) ?? animationFrame(animation, position).scene.title;
  const state = () => ({ position, duration, speed, playing, chapter: chapter() });
  function update(next: number, force = false) {
    const previous = chapter();
    position = Math.max(0, Math.min(duration, next));
    if (chapter() !== previous) notify({ type: 'chapter-changed', chapter: chapter() });
    if (force || Math.abs(position - lastReported) >= 0.25) {
      lastReported = position;
      notify({ type: 'position-changed', seconds: position });
    } else notify();
  }
  function pause() {
    if (frame !== undefined) clock.cancel(frame);
    frame = undefined;
    if (!playing) return;
    playing = false;
    notify({ type: 'playback-paused' });
  }
  const positionNow = () => anchor + Math.max(0, clock.now() - startedAt) / 1000 * speed;
  function tick() {
    if (!playing) return;
    update(positionNow());
    if (position >= duration) {
      pause();
      if (!completed) notify({ type: 'activity-completed' });
      completed = true;
    } else frame = clock.schedule(tick);
  }
  function reanchor() { anchor = position; startedAt = clock.now(); }
  function restore(input: unknown) {
    if (!record(input) || !numberIn(input.position, 0, duration) || !numberIn(input.speed, .25, 4)) {
      throw Error('Invalid animation state.');
    }
    pause();
    speed = input.speed;
    completed = input.position === duration;
    update(input.position, true);
  }
  return { state, restore, restrict: pause, dispose: pause,
    command(command: RuntimeCommand) {
      switch (command.type) {
        case 'play':
          if (playing) return;
          if (position >= duration) { completed = false; update(0, true); }
          playing = true; reanchor();
          frame = clock.schedule(tick);
          notify({ type: 'playback-started' });
          break;
        case 'pause':
          if (playing) { update(positionNow(), true); pause(); }
          break;
        case 'seek':
          if (!numberIn(command.seconds, 0, duration)) throw Error('Seek is outside the timeline.');
          completed = false;
          update(command.seconds, true); reanchor();
          break;
        case 'speed':
          if (!numberIn(command.speed, .25, 4)) throw Error('Unsupported playback speed.');
          if (playing) update(positionNow());
          speed = command.speed; reanchor();
          break;
        case 'reset': restore({ position: 0, speed: 1 }); break;
      }
    },
  };
}

// Asset JSON selects a registered component. Parameters and computations belong to code.
export const simulations = {
  'rectangle-area': {
    parameter: 'width', label: 'Width', min: 1, max: 10, step: 1, output: 'Area',
    compute: (width: number) => width * 3,
  },
} as const;
export function simulationDefinition(value: unknown) {
  if (!record(value) || typeof value.component !== 'string' || !Object.hasOwn(simulations, value.component)) {
    throw Error('Unknown simulation component.');
  }
  const model = simulations[value.component as keyof typeof simulations];
  if (!numberIn(value.initial, model.min, model.max) || !Number.isInteger(value.initial)) {
    throw Error('Invalid initial simulation parameter.');
  }
  return { model, initial: value.initial };
}

export function simulationDriver(content: unknown, notify: Notify) {
  const { model, initial } = simulationDefinition(content);
  let value = initial;
  const update = (next: unknown) => {
    if (!numberIn(next, model.min, model.max) || !Number.isInteger(next)) throw Error('Invalid simulation parameter.');
    if (next === value) return;
    value = next;
    notify({ type: 'parameter-changed', name: model.parameter, value });
  };
  return { model, state: () => ({ value, output: model.compute(value) }),
    restore(snapshot: unknown) { update(record(snapshot) ? snapshot.value : undefined); },
    command(command: RuntimeCommand) {
      if (command.type === 'reset') update(initial);
      if (command.type === 'parameter') {
        if (command.name !== model.parameter) throw Error('Unknown simulation parameter.');
        update(command.value);
      }
    },
  };
}

export function practiceQuestion(value: unknown) {
  if (!record(value) || typeof value.prompt !== 'string' || !value.prompt.trim() ||
      !Array.isArray(value.options) || value.options.length < 2 || value.options.length > 8 ||
      !value.options.every((option: unknown): option is string => typeof option === 'string' && !!option.trim()) ||
      !numberIn(value.correct, 0, value.options.length - 1) || !Number.isInteger(value.correct) ||
      typeof value.feedback !== 'string') throw Error('Invalid formative question.');
  return { prompt: value.prompt, options: value.options as string[], correct: value.correct, feedback: value.feedback };
}

export function practiceDriver(content: unknown, notify: Notify) {
  const question = practiceQuestion(content);
  let answer: number | null = null;
  function readAnswer(value: unknown) {
    if (!numberIn(value, 0, question.options.length - 1) || !Number.isInteger(value)) throw Error('Invalid answer.');
    return value;
  }
  return { question, state: () => ({ answer, correct: answer === null ? null : answer === question.correct }),
    restore(snapshot: unknown) {
      if (!record(snapshot)) throw Error('Invalid practice state.');
      answer = snapshot.answer === null ? null : readAnswer(snapshot.answer);
    },
    command(command: RuntimeCommand) {
      if (command.type === 'reset') answer = null;
      if (command.type === 'answer' && answer === null) {
        answer = readAnswer(command.option);
        notify({ type: 'answer-submitted', response: answer });
        notify({ type: 'activity-completed' });
      }
    },
  };
}
