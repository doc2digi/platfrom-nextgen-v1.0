import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AnyInteraction } from '../../../../../../../../packages/domain/src/project/types';
import type { VideoPlaybackTick } from './useVideoEngine';
import { useInteractionEngine } from './useInteractionEngine';

function interaction(
  id: string,
  timestamp: number,
  options: any & {
    pauseVideo?: boolean;
    duration?: number;
  } = {},
): AnyInteraction {
  return {
    id,
    type: 'popup-text',
    title: id,
    timestamp,
    pauseVideo: options.pauseVideo ?? false,
    duration: options.duration,
    x: 50,
    y: 50,
    ...options,
  } as AnyInteraction;
}

function blocking(
  id: string,
  timestamp: number,
  options: Partial<AnyInteraction> = {},
): AnyInteraction {
  return interaction(id, timestamp, {
    type: 'multiple-choice',
    pauseVideo: true,
    ...options,
  });
}

function tick(
  previousTime: number,
  currentTime: number,
  options: Partial<VideoPlaybackTick> = {},
): VideoPlaybackTick {
  return {
    previousTime,
    currentTime,
    duration: 120,
    source: 'frame',
    seeking: false,
    playing: true,
    ...options,
  };
}

function setup(
  interactions: AnyInteraction[],
  enabled = true,
) {
  const onPauseRequested = vi.fn();
  const onSeekRequested = vi.fn();
  const onResumeRequested = vi.fn();
  const onPresented = vi.fn();
  const onCompleted = vi.fn();
  const onDismissed = vi.fn();

  const hook = renderHook(
    ({ items, active }: { items: AnyInteraction[]; active: boolean }) =>
      useInteractionEngine({
        interactions: items,
        enabled: active,
        onPauseRequested,
        onSeekRequested,
        onResumeRequested,
        onPresented,
        onCompleted,
        onDismissed,
      }),
    {
      initialProps: {
        items: interactions,
        active: enabled,
      },
    },
  );

  return {
    ...hook,
    onPauseRequested,
    onSeekRequested,
    onResumeRequested,
    onPresented,
    onCompleted,
    onDismissed,
  };
}

it('plays a bounded review, presents a fresh retry once, then returns without replaying other checkpoints', () => {
  const source = blocking('source',30,{type:'true-false',isTrue:true,videoBranching:{enabled:true,routes:[{id:'review',condition:'incorrect',action:'review',startTime:5,endTime:15,returnTime:31,retryInteractionId:'retry'}]}} as Partial<AnyInteraction>);
  const retry = blocking('retry',70,{type:'true-false',isTrue:true} as Partial<AnyInteraction>);
  const {result,onSeekRequested,onCompleted,onResumeRequested} = setup([source,retry,blocking('inside-review',10)]);
  act(()=>result.current.presentInteraction('source'));
  onCompleted.mockClear();
  act(()=>result.current.completeInteraction('source',{correct:false,response:{booleanAnswer:false}}));
  expect(onSeekRequested).toHaveBeenLastCalledWith(5,source,'branch-review');
  expect(onCompleted).not.toHaveBeenCalled();
  expect(result.current.branchStatus).toMatch(/review/);
  act(()=>{ result.current.processPlaybackTick(tick(5,8)); result.current.processPlaybackTick(tick(8,11)); });
  expect(result.current.presentedInteraction).toBeNull();
  act(()=>{ result.current.processPlaybackTick(tick(11,14)); result.current.processPlaybackTick(tick(14,15.2)); });
  expect(result.current.presentedInteractionId).toBe('retry');
  onSeekRequested.mockClear();
  act(() => result.current.processPlaybackTick(tick(15.2, 16)));
  expect(onSeekRequested).toHaveBeenLastCalledWith(15.2, retry, 'checkpoint');
  expect(onCompleted).toHaveBeenCalledWith(source,expect.objectContaining({response:{booleanAnswer:false}}));
  act(()=>result.current.resumeInteraction());
  expect(result.current.presentedInteractionId).toBe('retry');
  act(()=>result.current.completeInteraction('retry',{correct:false,response:{booleanAnswer:false}}));
  expect(onSeekRequested).toHaveBeenLastCalledWith(31,source,'branch-return');
  expect(onResumeRequested).toHaveBeenLastCalledWith(source);
  expect(result.current.branchStatus).toBeNull();
  expect(result.current.presentedInteraction).toBeNull();
  act(()=>result.current.processPlaybackTick(tick(69,71)));
  expect(result.current.presentedInteraction).toBeNull();
});

it('returns automatically after a review without a retry question', () => {
  const source = blocking('source',30,{type:'true-false',isTrue:true,videoBranching:{enabled:true,routes:[{id:'review',condition:'incorrect',action:'review',startTime:5,endTime:15,returnTime:31}]}} as Partial<AnyInteraction>);
  const {result,onSeekRequested,onCompleted}=setup([source]);
  act(()=>result.current.presentInteraction(source));
  act(()=>result.current.completeInteraction(source.id,{correct:false,response:{booleanAnswer:false}}));
  act(()=>{ for (let time=5;time<15;time+=1) result.current.processPlaybackTick(tick(time,time+1)); });
  expect(onCompleted).toHaveBeenCalledTimes(1);
  expect(onSeekRequested).toHaveBeenLastCalledWith(31,source,'branch-return');
  expect(result.current.branchStatus).toBeNull();
});

it('keeps retries off the main timeline when their path was not selected', () => {
  const source = blocking('source',30,{type:'true-false',isTrue:true,videoBranching:{enabled:true,routes:[{id:'review',condition:'incorrect',action:'review',startTime:5,endTime:15,returnTime:31,retryInteractionId:'retry'}]}} as Partial<AnyInteraction>);
  const {result,onSeekRequested}=setup([source,blocking('retry',70)]);
  act(()=>result.current.presentInteraction('source'));
  onSeekRequested.mockClear();
  act(()=>result.current.completeInteraction('source',{correct:true,response:{booleanAnswer:true}}));
  expect(onSeekRequested).not.toHaveBeenCalled();
  act(()=>result.current.processPlaybackTick(tick(69,71)));
  expect(result.current.presentedInteraction).toBeNull();
});

it('keeps review seeking inside watched review content and redirects native skips', () => {
  const source=blocking('source',30,{type:'true-false',isTrue:true,videoBranching:{enabled:true,routes:[{id:'review',condition:'incorrect',action:'review',startTime:5,endTime:15,returnTime:31}]}} as Partial<AnyInteraction>);
  const {result,onSeekRequested,onCompleted}=setup([source]);
  act(()=>result.current.presentInteraction(source));
  act(()=>result.current.completeInteraction(source.id,{correct:false,response:{booleanAnswer:false}}));
  act(()=>result.current.processPlaybackTick(tick(5,7)));
  expect(result.current.getBranchSeekTime(1)).toBe(5);
  expect(result.current.getBranchSeekTime(50)).toBe(7);
  expect(result.current.getBranchSeekTime(6)).toBe(6);
  act(()=>result.current.processPlaybackTick(tick(7,50)));
  expect(onSeekRequested).toHaveBeenLastCalledWith(7,source,'branch-review');
  expect(onCompleted).not.toHaveBeenCalled();
  act(()=>result.current.processPlaybackTick(tick(6,7)));
  expect(result.current.branchStatus).not.toBeNull();
});

it('restores a pending retry after reload and returns to its authored destination', () => {
  const source=blocking('source',30,{type:'true-false',isTrue:true,videoBranching:{enabled:true,routes:[{id:'review',condition:'incorrect',action:'review',startTime:5,endTime:15,returnTime:31,retryInteractionId:'retry'}]}} as Partial<AnyInteraction>);
  const retry=blocking('retry',70,{type:'true-false',isTrue:true} as Partial<AnyInteraction>);
  const {result,onSeekRequested}=setup([source,retry]);
  act(()=>result.current.restoreBranchProgress(15,{source:{completed:true,response:{booleanAnswer:false}}}));
  expect(result.current.presentedInteractionId).toBe('retry');
  expect(result.current.assignedInteractionIds.has('retry')).toBe(true);
  act(()=>result.current.completeInteraction('retry',{correct:true,response:{booleanAnswer:true}}));
  expect(onSeekRequested).toHaveBeenLastCalledWith(31,source,'branch-return');
});

it('restarts an interrupted review checkpoint even if its review clip was later in the video', () => {
  const source=blocking('source',30,{type:'true-false',isTrue:true,videoBranching:{enabled:true,routes:[{id:'review',condition:'incorrect',action:'review',startTime:50,endTime:60,returnTime:31}]}} as Partial<AnyInteraction>);
  const {result,onSeekRequested}=setup([source]);
  act(()=>result.current.restoreBranchProgress(55,{}));
  expect(result.current.presentedInteractionId).toBe('source');
  expect(onSeekRequested).toHaveBeenLastCalledWith(30,source,'checkpoint');
});

describe('useInteractionEngine', () => {
  it('triggers an interaction placed at the start of the video on the first playing tick', () => {
    const opening = blocking('opening', 0);
    const { result, onPresented } = setup([opening]);

    act(() => {
      result.current.processPlaybackTick(tick(0, 0));
      result.current.processPlaybackTick(tick(0, 0));
    });

    expect(result.current.presentedInteractionId).toBe('opening');
    expect(onPresented).toHaveBeenCalledOnce();
  });

  it('triggers a marker when playback crosses its timestamp even if no frame lands exactly on it', () => {
    const quiz = blocking('quiz-12', 12);
    const { result, onPauseRequested, onSeekRequested, onPresented } = setup([
      quiz,
    ]);

    act(() => {
      result.current.processPlaybackTick(tick(11.72, 12.34));
    });

    expect(result.current.presentedInteractionId).toBe('quiz-12');
    expect(result.current.hasBlockingInteraction).toBe(true);
    expect(onPauseRequested).toHaveBeenCalledOnce();
    expect(onPauseRequested).toHaveBeenCalledWith(quiz);
    expect(onSeekRequested).toHaveBeenCalledWith(
      12,
      quiz,
      'checkpoint',
    );
    expect(onPresented).toHaveBeenCalledWith(quiz, 'playback');
  });

  it('stops a seek at the earliest unanswered required checkpoint', () => {
    const quiz = blocking('quiz-20', 20);
    const { result, onPresented } = setup([quiz]);

    act(() => {
      result.current.processPlaybackTick(
        tick(5, 40, {
          source: 'seeked',
          playing: false,
        }),
      );
    });

    expect(result.current.presentedInteractionId).toBe('quiz-20');
    expect(onPresented).toHaveBeenCalledWith(quiz, 'playback');
  });

  it('does not auto-trigger while playback is paused', () => {
    const quiz = blocking('quiz-12', 12);
    const { result } = setup([quiz]);

    act(() => {
      result.current.processPlaybackTick(
        tick(11, 13, { playing: false }),
      );
    });

    expect(result.current.presentedInteraction).toBeNull();
  });

  it('can disable automatic triggering while still allowing manual presentation', () => {
    const quiz = blocking('quiz-12', 12);
    const { result } = setup([quiz], false);

    act(() => {
      result.current.processPlaybackTick(tick(11, 13));
    });

    expect(result.current.presentedInteraction).toBeNull();

    act(() => {
      const opened = result.current.presentInteraction(quiz, {
        force: true,
        honorPauseBehavior: false,
      });
      expect(opened).toBe(true);
    });

    expect(result.current.presentedInteractionId).toBe('quiz-12');
  });

  it('shows the earliest blocking checkpoint first when one tick crosses multiple blockers', () => {
    const first = blocking('quiz-10', 10);
    const second = blocking('quiz-12', 12);
    const { result, onResumeRequested } = setup([second, first]);

    act(() => {
      result.current.processPlaybackTick(tick(9.5, 12.4));
    });

    expect(result.current.presentedInteractionId).toBe('quiz-10');
    expect(result.current.queuedInteractionIds).toEqual([]);

    act(() => {
      result.current.completeInteraction('quiz-10');
    });

    expect(result.current.presentedInteraction).toBeNull();
    expect(onResumeRequested).toHaveBeenCalledOnce();

    // After the player snaps back to 10s and resumes, the later checkpoint is
    // crossed naturally and should then appear.
    act(() => {
      result.current.processPlaybackTick(tick(10.1, 12.1));
    });

    expect(result.current.presentedInteractionId).toBe('quiz-12');
  });

  it('prioritizes a blocking checkpoint over a transient popup crossed in the same tick', () => {
    const popup = interaction('popup-10', 10, {
      pauseVideo: false,
      duration: 5,
    });
    const quiz = blocking('quiz-10-2', 10.2);
    const { result, onPresented } = setup([popup, quiz]);

    act(() => {
      result.current.processPlaybackTick(tick(9.8, 10.4));
    });

    expect(result.current.presentedInteractionId).toBe('quiz-10-2');
    expect(onPresented).toHaveBeenCalledTimes(1);
    expect(onPresented).toHaveBeenCalledWith(quiz, 'playback');
  });

  it('replaces an already visible transient popup when a blocking checkpoint is crossed', () => {
    const popup = interaction('popup-5', 5, {
      pauseVideo: false,
      duration: 10,
    });
    const quiz = blocking('quiz-6', 6);
    const { result, onDismissed } = setup([popup, quiz]);

    act(() => {
      result.current.processPlaybackTick(tick(4.9, 5.1));
    });

    expect(result.current.presentedInteractionId).toBe('popup-5');

    act(() => {
      result.current.processPlaybackTick(tick(5.8, 6.1));
    });

    expect(onDismissed).toHaveBeenCalledWith(popup);
    expect(result.current.dismissedInteractionIds.has('popup-5')).toBe(true);
    expect(result.current.presentedInteractionId).toBe('quiz-6');
  });

  it('expires transient interactions using media time rather than wall-clock time', () => {
    const popup = interaction('popup-5', 5, {
      pauseVideo: false,
      duration: 2,
    });
    const { result, onDismissed } = setup([popup]);

    act(() => {
      result.current.processPlaybackTick(tick(4.9, 5.1));
    });
    expect(result.current.presentedInteractionId).toBe('popup-5');

    act(() => {
      result.current.processPlaybackTick(tick(5.1, 6.99));
    });
    expect(result.current.presentedInteractionId).toBe('popup-5');

    act(() => {
      result.current.processPlaybackTick(tick(6.99, 7.01));
    });

    expect(result.current.presentedInteraction).toBeNull();
    expect(result.current.dismissedInteractionIds.has('popup-5')).toBe(true);
    expect(onDismissed).toHaveBeenCalledWith(popup);
  });

  it('does not automatically replay a completed interaction until rewind resets interactions after the destination', () => {
    const quiz = blocking('quiz-12', 12);
    const { result } = setup([quiz]);

    act(() => {
      result.current.processPlaybackTick(tick(11.7, 12.2));
      result.current.completeInteraction('quiz-12');
    });

    expect(result.current.completedInteractionIds.has('quiz-12')).toBe(true);

    act(() => {
      result.current.processPlaybackTick(tick(11.8, 12.3));
    });
    expect(result.current.presentedInteraction).toBeNull();

    act(() => {
      result.current.resetInteractionsAfterTime(5);
    });

    expect(result.current.completedInteractionIds.has('quiz-12')).toBe(false);

    act(() => {
      result.current.processPlaybackTick(tick(11.8, 12.3));
    });

    expect(result.current.presentedInteractionId).toBe('quiz-12');
  });

  it('allows manual reopening of a previously completed interaction', () => {
    const quiz = blocking('quiz-12', 12);
    const { result } = setup([quiz]);

    act(() => {
      result.current.markCompleted('quiz-12');
    });

    expect(result.current.completedInteractionIds.has('quiz-12')).toBe(true);

    act(() => {
      const opened = result.current.presentInteraction('quiz-12', {
        force: true,
        honorPauseBehavior: false,
      });
      expect(opened).toBe(true);
    });

    expect(result.current.presentedInteractionId).toBe('quiz-12');
  });

  it('applies adaptive seek after completion and does not resume normal playback', () => {
    const quiz = blocking('quiz-adaptive', 12, {
      adaptiveCorrectSeek: 30,
      adaptiveIncorrectSeek: 8,
    });
    const { result, onSeekRequested, onResumeRequested } = setup([quiz]);

    act(() => {
      result.current.processPlaybackTick(tick(11.7, 12.2));
    });

    onSeekRequested.mockClear();

    act(() => {
      result.current.completeInteraction('quiz-adaptive', {
        correct: true,
      });
    });

    expect(onSeekRequested).toHaveBeenCalledWith(
      30,
      quiz,
      'adaptive-correct',
    );
    expect(onResumeRequested).not.toHaveBeenCalled();
    expect(result.current.presentedInteraction).toBeNull();
  });

  it('resumeInteraction marks the interaction complete and requests resume only when nothing else is pending', () => {
    const quiz = blocking('quiz-12', 12);
    const { result, onCompleted, onResumeRequested } = setup([quiz]);

    act(() => {
      result.current.processPlaybackTick(tick(11.8, 12.1));
    });

    act(() => {
      result.current.resumeInteraction();
    });

    expect(result.current.presentedInteraction).toBeNull();
    expect(result.current.completedInteractionIds.has('quiz-12')).toBe(true);
    expect(onCompleted).toHaveBeenCalledWith(quiz);
    expect(onResumeRequested).toHaveBeenCalledWith(quiz);
  });

  it('cleans up active and historical state when interactions are removed from the project', () => {
    const quiz = blocking('quiz-12', 12);
    const { result, rerender } = setup([quiz]);

    act(() => {
      result.current.processPlaybackTick(tick(11.8, 12.1));
      result.current.markCompleted('quiz-12');
    });

    expect(result.current.presentedInteractionId).toBe('quiz-12');
    expect(result.current.completedInteractionIds.has('quiz-12')).toBe(true);

    rerender({ items: [], active: true });

    expect(result.current.presentedInteraction).toBeNull();
    expect(result.current.completedInteractionIds.has('quiz-12')).toBe(false);
    expect(result.current.queuedInteractionIds).toEqual([]);
  });
});


describe('required checkpoint recovery', () => {
  it('re-pauses an unanswered checkpoint and still presents the next after completion', () => {
    const first = blocking('first', 10);
    const second = blocking('second', 20);
    const { result, onPauseRequested, onSeekRequested } = setup([first, second]);
    act(() => result.current.processPlaybackTick(tick(9, 10.2)));
    onPauseRequested.mockClear();
    act(() => result.current.processPlaybackTick(tick(10, 25)));
    expect(result.current.presentedInteractionId).toBe('first');
    expect(onPauseRequested).toHaveBeenCalledWith(first);
    expect(onSeekRequested).toHaveBeenLastCalledWith(10, first, 'checkpoint');
    act(() => result.current.completeInteraction('first'));
    act(() => result.current.processPlaybackTick(tick(10, 20.2)));
    expect(result.current.presentedInteractionId).toBe('second');
  });

  it('restores the earliest unanswered ordinary checkpoint without reopening saved answers', () => {
    const { result } = setup([blocking('first', 10), blocking('second', 20)]);
    act(() => result.current.restoreBranchProgress(35, { first: { completed: true } }));
    expect(result.current.completedInteractionIds.has('first')).toBe(true);
    expect(result.current.presentedInteractionId).toBe('second');
  });

  it('cannot replace an unanswered required checkpoint using another marker', () => {
    const { result } = setup([blocking('first', 10), blocking('second', 20)]);
    act(() => result.current.presentInteraction('first'));
    act(() => expect(result.current.presentInteraction('second')).toBe(false));
    expect(result.current.presentedInteractionId).toBe('first');
  });

  it('does not gate optional, inactive or branch-only questions on a seek', () => {
    const { result } = setup([blocking('optional', 10, { required: false }), blocking('inactive', 15, { active: false })]);
    act(() => result.current.processPlaybackTick(tick(0, 30, { source: 'seeked', playing: false })));
    expect(result.current.presentedInteraction).toBeNull();
  });
});
