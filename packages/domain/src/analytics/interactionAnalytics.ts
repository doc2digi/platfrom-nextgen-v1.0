export interface InteractionEvent { id: string; event: string; interactionId: string; interactionType?: string; projectId?: string; deploymentId?: string; answerSeconds?: number;
  revision?: { question?: string; title?: string; learnerAnswer?: string; correctAnswer?: string; options?: {text: string; selected?: boolean; correct?: boolean}[] };
  learnerId?: string; sessionId?: string; lessonTitle?: string; learnerName?: string; learnerEmail?: string; orgId?: string; recordedAt?: number; correct?: boolean; score?: number; attemptNumber?: number; }

export const eventLearnerKey = (event: InteractionEvent) => event.learnerId || event.learnerEmail || event.sessionId || `unknown:${event.id}`;
const percent = (correct: number, total: number) => total ? Math.round(correct / total * 100) : null;

/** One outcome per learner and checkpoint; retries remain available as separate attempts. */
export function aggregateInteractions(input: InteractionEvent[]) {
  const events = [...new Map(input.map(event => [event.id, event])).values()];
  const submissions = events.filter(event => event.event === 'completed');
  const grouped = new Map<string, InteractionEvent[]>();
  for (const event of events) {
    const group = grouped.get(event.interactionId) || [];
    group.push(event); grouped.set(event.interactionId, group);
  }
  const latest = (attempts: InteractionEvent[]) => {
    const learners = new Map<string, InteractionEvent>();
    for (const attempt of attempts) {
      const key = eventLearnerKey(attempt);
      const previous = learners.get(key);
      if (!previous || Number(attempt.recordedAt || 0) > Number(previous.recordedAt || 0) ||
        (Number(attempt.recordedAt || 0) === Number(previous.recordedAt || 0) && Number(attempt.attemptNumber || 0) > Number(previous.attemptNumber || 0))) learners.set(key, attempt);
    }
    return [...learners.values()];
  };
  const metrics = (attempts: InteractionEvent[]) => {
    const outcomes = latest(attempts);
    const graded = outcomes.filter(event => typeof event.correct === 'boolean');
    const first = latest(attempts.filter(event => event.attemptNumber === 1 && typeof event.correct === 'boolean'));
    const times = attempts.flatMap(event => typeof event.answerSeconds === 'number' && Number.isFinite(event.answerSeconds) && event.answerSeconds >= 0 ? [event.answerSeconds] : []);
    return {
      learners: new Set(attempts.map(eventLearnerKey)).size,
      submissions: attempts.length,
      latestAccuracy: percent(graded.filter(event => event.correct === true).length, graded.length),
      firstTryAccuracy: percent(first.filter(event => event.correct === true).length, first.length),
      firstTryCount: first.length,
      latestCorrect: graded.filter(event => event.correct === true).length,
      latestIncorrect: graded.filter(event => event.correct === false).length,
      ungraded: outcomes.filter(event => typeof event.correct !== 'boolean').length,
      retries: attempts.filter(event => Number(event.attemptNumber) > 1).length,
      averageSeconds: times.length ? Math.round(times.reduce((sum, time) => sum + time, 0) / times.length) : null,
    };
  };
  const checkpoints = [...grouped.entries()].map(([id, group]) => {
    const attempts = group.filter(event => event.event === 'completed');
    const presented = new Set(group.filter(event => event.event === 'presented').map(eventLearnerKey));
    const completed = new Set(attempts.map(eventLearnerKey));
    const definition = [...group].sort((a,b) => Number(b.recordedAt || 0) - Number(a.recordedAt || 0))[0];
    return { id, question: definition.revision?.question || definition.revision?.title || definition.interactionType?.replaceAll('-', ' ') || 'Checkpoint',
      ...metrics(attempts), presented: presented.size,
      unanswered: [...presented].filter(key => !completed.has(key)).length,
    };
  }).sort((a,b) => b.latestIncorrect - a.latestIncorrect || b.unanswered - a.unanswered || (a.firstTryAccuracy ?? 101) - (b.firstTryAccuracy ?? 101));
  // Overall accuracy gives each learner/checkpoint pair one vote.
  const checkpointOutcomes = new Map<string, InteractionEvent>();
  for (const attempt of submissions) {
    const key = JSON.stringify([attempt.interactionId, eventLearnerKey(attempt)]);
    const previous = checkpointOutcomes.get(key);
    if (!previous || Number(attempt.recordedAt || 0) > Number(previous.recordedAt || 0) || (Number(attempt.recordedAt || 0) === Number(previous.recordedAt || 0) && Number(attempt.attemptNumber || 0) > Number(previous.attemptNumber || 0))) checkpointOutcomes.set(key, attempt);
  }
  const graded = [...checkpointOutcomes.values()].filter(event => typeof event.correct === 'boolean');
  const firstByPair = new Map<string, InteractionEvent>();
  for (const attempt of submissions.filter(event => event.attemptNumber === 1 && typeof event.correct === 'boolean')) {
    const key = JSON.stringify([attempt.interactionId, eventLearnerKey(attempt)]);
    const previous = firstByPair.get(key);
    if (!previous || Number(attempt.recordedAt || 0) >= Number(previous.recordedAt || 0)) firstByPair.set(key, attempt);
  }
  const first = [...firstByPair.values()];
  return { ...metrics(submissions), learners: new Set(events.map(eventLearnerKey)).size, checkpoints,
    latestAccuracy: percent(graded.filter(event => event.correct === true).length, graded.length),
    firstTryAccuracy: percent(first.filter(event => event.correct === true).length, first.length),
  };
}
