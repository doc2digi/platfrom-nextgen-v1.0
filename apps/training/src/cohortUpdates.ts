import { calendarDate } from './sprints.ts';
import { text } from './policy.ts';

export type CohortUpdate = {
  id: string;
  title: string;
  body: string;
  eventDate: string;
  archived: boolean;
  publishedAt: number;
};

export function updateFields(input: Record<string, unknown>) {
  if (typeof input.archived !== 'boolean') throw new Error('Invalid update status');
  return {
    title: text(input.title, 150),
    body: text(input.body, 6000),
    eventDate: calendarDate(input.eventDate),
    archived: input.archived,
  };
}

export function reminderWindow(date: string, today: string) {
  const days = (Date.parse(date) - Date.parse(today)) / 86_400_000;
  return days >= 0 && days <= 7;
}
