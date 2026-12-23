import type { AnyInteraction } from './types';

export interface VideoBranchRoute {
  id: string;
  condition: 'correct' | 'incorrect' | 'option';
  optionId?: string;
  action: 'continue' | 'jump' | 'review';
  message?: string;
  /** Absolute media times, in seconds. */
  startTime?: number;
  endTime?: number;
  returnTime?: number;
  /** A separate, authored question; shown once, after the review. */
  retryInteractionId?: string;
}
export interface VideoBranchingConfig { enabled: boolean; routes: VideoBranchRoute[]; }
export interface BranchAnswer {
  correct?: boolean;
  response?: { selectedOptionId?: string; selectedOptionIds?: string[]; booleanAnswer?: boolean; textAnswer?: string };
}

export const supportsVideoBranching = (item: { type: string }) => ['multiple-choice','true-false','fill-blank','confidence-answer'].includes(item.type);

/** Independently grade the response used to select an authored video path. */
export function videoBranchAnswer(interaction: AnyInteraction, answer: BranchAnswer): { correct:boolean; selected?:string } | undefined {
  const response = answer.response;
  let correct: boolean | undefined;
  let selected: string | undefined;
  if (interaction.type === 'multiple-choice' || interaction.type === 'confidence-answer') {
    const ids = response?.selectedOptionIds || (response?.selectedOptionId ? [response.selectedOptionId] : []);
    if (!Array.isArray(ids) || !Array.isArray(interaction.options) || ids.some(id => typeof id !== 'string')) return;
    if (!ids.length || new Set(ids).size !== ids.length || ids.some(id => !interaction.options.some(o => o.id === id))) return;
    const expected = interaction.options.filter(o => o.isCorrect).map(o => o.id);
    correct = expected.length === ids.length && expected.every(id => ids.includes(id));
    if (ids.length === 1) selected = ids[0];
  } else if (interaction.type === 'true-false') {
    if (typeof response?.booleanAnswer !== 'boolean') return;
    correct = response.booleanAnswer === interaction.isTrue;
    selected = String(response.booleanAnswer);
  } else if (interaction.type === 'fill-blank') {
    if (typeof response?.textAnswer !== 'string' || !response.textAnswer.trim()) return;
    const normalize = (s: string) => interaction.caseSensitive ? s.trim() : s.trim().toLocaleLowerCase();
    correct = (interaction.correctAnswers || (interaction.correctAnswer ? [interaction.correctAnswer] : [])).some(s => normalize(s) === normalize(response.textAnswer!));
  }
  return typeof correct === 'boolean' ? {correct,selected} : undefined;
}

/** Derive a route from the authored answer key, never a client-supplied route ID. */
export function resolveVideoBranch(interaction: AnyInteraction, answer: BranchAnswer): VideoBranchRoute | undefined {
  if (!interaction.videoBranching?.enabled || !Array.isArray(interaction.videoBranching.routes)) return;
  const evaluated = videoBranchAnswer(interaction, answer);
  if (!evaluated) return;
  const {correct,selected} = evaluated;
  const routes = interaction.videoBranching.routes;
  return routes.find(route => route.condition === 'option' && route.optionId === selected)
    || routes.find(route => route.condition === (correct ? 'correct' : 'incorrect'));
}

export function branchRetryIds(interactions: AnyInteraction[]): Set<string> {
  return new Set(interactions.flatMap(item => item.active !== false && item.videoBranching?.enabled && Array.isArray(item.videoBranching.routes) ? item.videoBranching.routes.filter(r => r && r.action === 'review' && r.retryInteractionId).map(r => r.retryInteractionId!) : []));
}

/** Only the retries selected by completed, independently resolved source answers count. */
export function assignedInteractionIds(interactions: AnyInteraction[], attempts: Record<string, { completed?: boolean; response?: unknown }>): Set<string> {
  const retryIds = branchRetryIds(interactions);
  const assigned = new Set(interactions.filter(item => item.active !== false && !retryIds.has(item.id)).map(item => item.id));
  for (const item of interactions) {
    const attempt = attempts[item.id];
    if (!assigned.has(item.id) || !attempt?.completed) continue;
    const route = resolveVideoBranch(item, { response: attempt.response as BranchAnswer['response'] });
    if (route?.action === 'review' && route.retryInteractionId) assigned.add(route.retryInteractionId);
  }
  return assigned;
}

export interface BranchValidationIssue { interactionId: string; routeId?: string; message: string; }
export function validateVideoBranches(interactions: AnyInteraction[], duration: number): BranchValidationIssue[] {
  const issues: BranchValidationIssue[] = [];
  const active = interactions.filter(item => item.active !== false);
  const byId = new Map(active.map(item => [item.id, item]));
  const retries = branchRetryIds(active);
  const validTime = (time: unknown): time is number => typeof time === 'number' && Number.isFinite(time) && time >= 0 && time < duration;
  for (const item of active) {
    const config = item.videoBranching;
    if (!config?.enabled) continue;
    const add = (message: string, routeId?: string) => issues.push({ interactionId:item.id, routeId, message });
    if (!supportsVideoBranching(item)) add('This interaction type cannot branch.');
    if (!Array.isArray(config.routes) || config.routes.some(route => !route || typeof route !== 'object')) { add('Choose valid branch routes.'); continue; }
    if (!config.routes.length) add('Add at least one route or disable branching.');
    if (config.routes.length > 10) add('Use at most ten routes per checkpoint.');
    if (item.type === 'multiple-choice' && item.allowMultiple && config.routes.some(r => r.condition === 'option')) add('Use correct/incorrect routes for questions with multiple answers.');
    const seen = new Set<string>(), ids = new Set<string>();
    for (const route of config.routes) {
      if (typeof route.id !== 'string' || !route.id || ids.has(route.id)) add('Each route needs a unique ID.',route.id);
      ids.add(route.id);
      const key = `${route.condition}:${route.condition === 'option' ? route.optionId : ''}`;
      if (seen.has(key)) add('Only one route can handle each answer condition.',route.id);
      seen.add(key);
      if (!['correct','incorrect','option'].includes(route.condition) || !['continue','jump','review'].includes(route.action)) add('Choose a valid condition and action.',route.id);
      if (route.condition === 'option') {
        const options = item.type === 'true-false' ? ['true','false'] : item.type === 'multiple-choice' || item.type === 'confidence-answer' ? item.options.map(o => o.id) : [];
        if (!options.includes(route.optionId || '')) add('Choose an answer that exists on this checkpoint.',route.id);
      }
      if (route.condition !== 'option') {
        const answers = item.type === 'true-false' ? [{id:'true',correct:item.isTrue},{id:'false',correct:!item.isTrue}] : (item.type === 'confidence-answer' || (item.type === 'multiple-choice' && !item.allowMultiple)) ? item.options.map(option => ({id:option.id,correct:option.isCorrect})) : [];
        const matching = answers.filter(answer => answer.correct === (route.condition === 'correct'));
        if (matching.length && matching.every(answer => config.routes.some(other => other.condition === 'option' && other.optionId === answer.id))) add('This default route is unreachable: every matching answer already has its own path.',route.id);
      }
      if (route.action === 'continue') continue;
      if (!validTime(route.startTime)) add('Choose a destination inside the video.',route.id);
      if (route.action === 'jump') {
        if ((route.startTime ?? -1) <= item.timestamp) add('A jump must move forward. Use a bounded review to revisit earlier content.',route.id);
      } else {
        if (!validTime(route.endTime) || (route.endTime ?? 0) <= (route.startTime ?? 0)) add('Review end must be after review start and inside the video.',route.id);
        if (!validTime(route.returnTime) || (route.returnTime ?? 0) <= item.timestamp) add('Return after the source checkpoint and before the video ends.',route.id);
        if (route.retryInteractionId) {
          const retry = byId.get(route.retryInteractionId);
          if (!retry || retry.id === item.id || !supportsVideoBranching(retry)) add('Choose a different, active question for the retry.',route.id);
          if (retry?.videoBranching?.enabled || retry?.adaptiveCorrectSeek !== undefined || retry?.adaptiveIncorrectSeek !== undefined) add('Retry questions cannot start another video branch; this prevents loops.',route.id);
          if (retry?.adaptivePractice?.enabled) add('Use a retry question without adaptive follow-ups to keep this path bounded.',route.id);
        }
      }
      const destination = route.action === 'review' ? route.returnTime : route.startTime;
      const crossed = active.find(other => other.id !== item.id && other.required !== false && !retries.has(other.id) && other.timestamp > item.timestamp && other.timestamp <= (destination ?? 0));
      if (crossed) add(`This path skips required checkpoint “${crossed.title}”. Return before it or mark it optional.`,route.id);
    }
    if (item.adaptivePractice?.enabled) add('Choose video branching or adaptive follow-up practice on this checkpoint, so they do not compete.');
  }
  return issues;
}
