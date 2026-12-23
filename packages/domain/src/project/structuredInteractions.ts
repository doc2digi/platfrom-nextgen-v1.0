import type { AnyInteraction, BaseInteraction } from './types';
import { interactionMediaError } from './interactionMedia';

export type StructuredInteractionType = 'matching' | 'categorization' | 'ordering' | 'diagram-labeling';
export interface StructuredInteraction extends BaseInteraction {
  type: StructuredInteractionType;
  prompt: string;
  explanation?: string;
  /** Display order is authoring order; the learner renderer shuffles answer banks. */
  items: Array<{ id: string; text: string; targetId?: string }>;
  targets: Array<{ id: string; text: string; x?: number; y?: number }>;
}
export interface StructuredResponse {
  assignments?: Record<string, string>;
  orderedItemIds?: string[];
}
export const isStructuredInteraction = (value: { type: string }): value is StructuredInteraction =>
  ['matching', 'categorization', 'ordering', 'diagram-labeling'].includes(value.type);

export function validateStructuredInteraction(value: AnyInteraction): void {
  if (!isStructuredInteraction(value)) return;
  const unique = (rows: Array<{id:string;text:string}>, label: string) => {
    if (!Array.isArray(rows) || rows.length < 2 || rows.length > 8 || rows.some(row => !row || typeof row.id !== 'string' || !row.id.trim() || typeof row.text !== 'string' || !row.text.trim() || row.text.length > 300) || new Set(rows.map(row => row.id)).size !== rows.length || new Set(rows.map(row => row.text.trim().toLowerCase())).size !== rows.length) throw new Error(`Add 2–8 distinct ${label}, each with text up to 300 characters.`);
  };
  if (typeof value.prompt !== 'string' || !value.prompt.trim() || value.prompt.length > 1000) throw new Error('Write an activity prompt (up to 1,000 characters).');
  unique(value.items, 'items');
  if (!value.pauseVideo) throw new Error('Pause the lesson for matching, sorting, and diagram activities.');
  if (value.type === 'ordering') return;
  unique(value.targets, value.type === 'categorization' ? 'categories' : 'targets');
  if (value.items.some(item => !value.targets.some(target => target.id === item.targetId))) throw new Error('Assign every item to a valid correct target.');
  if (value.type !== 'categorization' && (value.items.length !== value.targets.length || new Set(value.items.map(item => item.targetId)).size !== value.items.length)) throw new Error('Matching and diagram labels need one distinct target per item.');
  if (value.type === 'diagram-labeling') {
    if (!value.media || value.media.kind !== 'image') throw new Error('Attach a diagram image and description.');
    const error = interactionMediaError(value.media, true);
    if (error) throw new Error(error);
    if (value.targets.some(target => !Number.isFinite(target.x) || target.x! < 0 || target.x! > 100 || !Number.isFinite(target.y) || target.y! < 0 || target.y! > 100)) throw new Error('Position every diagram target inside the image.');
  }
}

/** Recompute correctness from the authored key rather than trusting client score flags. */
export function gradeStructuredInteraction(value: StructuredInteraction, response: unknown): boolean {
  try { validateStructuredInteraction(value); } catch { return false; }
  if (!response || typeof response !== 'object') return false;
  const answer = response as StructuredResponse;
  if (value.type === 'ordering') return Array.isArray(answer.orderedItemIds) && answer.orderedItemIds.length === value.items.length && value.items.every((item, index) => item.id === answer.orderedItemIds![index]);
  if (!answer.assignments || typeof answer.assignments !== 'object' || Array.isArray(answer.assignments) || Object.keys(answer.assignments).length !== value.items.length) return false;
  return value.items.every(item => Object.prototype.hasOwnProperty.call(answer.assignments, item.id) && answer.assignments![item.id] === item.targetId);
}

export function shuffled<T>(rows: T[]): T[] {
  const result = [...rows];
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}
