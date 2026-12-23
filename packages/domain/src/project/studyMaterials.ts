export function parseLessonTime(value: string): number | null {
  if (!/^\d+(?::[0-5]?\d){0,2}(?:\.\d+)?$/.test(value.trim())) return null;
  const result = value.trim().split(':').reduce((total, part) => total * 60 + Number(part), 0);
  return Number.isFinite(result) ? result : null;
}

export function safeResourceUrl(value: string): string | null {
  try {
    const url = new URL(value.trim());
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

export function validLessonRange(start: number | null, end: number | null, duration: number): boolean {
  return start !== null && end !== null && start >= 0 && end > start && duration > 0 && end <= duration;
}
