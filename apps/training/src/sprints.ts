export function weeklyGoals(value: unknown): string {
  if (typeof value !== 'string' || value.length > 6000 || value.split(/\r?\n/).length > 52) throw new Error('Invalid weekly goals');
  return value;
}

const dayMs = 86_400_000;

export function calendarDate(value: unknown): string {
  if (value == null || value === '') return '';
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Invalid date');
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new Error('Invalid date');
  return value;
}

export function sprintWeek(value: unknown): number | null {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || !/^\d{1,2}$/.test(value) || Number(value) < 1 || Number(value) > 52) {
    throw new Error('Invalid sprint week');
  }
  return Number(value);
}

export function sprintDay(now = new Date()): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export function weekOn(start: string | undefined, today: string): number | null {
  if (!start || today < start) return null;
  const week = Math.floor((Date.parse(today) - Date.parse(start)) / (7 * dayMs)) + 1;
  return Number.isFinite(week) ? week : null;
}

export function chooseNextTask<T extends { id: string; sprintWeek?: number | null; dueDate?: string }>(
  tasks: T[], statuses: ReadonlyMap<string, string>, currentWeek: number | null, today: string,
): T | undefined {
  const priority = (task: T) => {
    if (statuses.get(task.id) === 'revision') return 0;
    if (task.dueDate && task.dueDate <= today) return 1;
    if (task.sprintWeek === currentWeek && currentWeek !== null) return 2;
    if (task.sprintWeek && currentWeek && task.sprintWeek < currentWeek) return 3;
    return 4;
  };
  return tasks.filter(task => {
    const status = statuses.get(task.id);
    if (status === 'approved' || status === 'submitted') return false;
    return status === 'revision' || !task.sprintWeek || (currentWeek !== null && task.sprintWeek <= currentWeek) || Boolean(task.dueDate && task.dueDate <= today);
  }).sort((a, b) => priority(a) - priority(b)
    || (a.dueDate || '9999').localeCompare(b.dueDate || '9999')
    || (a.sprintWeek ?? 99) - (b.sprintWeek ?? 99))[0];
}

export function formatSprintDate(date: string): string {
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(date));
}
