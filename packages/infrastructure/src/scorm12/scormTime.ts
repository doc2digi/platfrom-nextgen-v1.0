function pad2(value: number): string {
  return String(Math.max(0, Math.floor(value))).padStart(2, '0');
}

/**
 * SCORM 1.2 CMITimespan format: HHHH:MM:SS.SS
 */
export function formatScorm12TimeSpan(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds)
    ? Math.max(0, totalSeconds)
    : 0;

  const centiseconds = Math.round(safe * 100);
  const hours = Math.floor(centiseconds / 360000);
  const minutes = Math.floor((centiseconds % 360000) / 6000);
  const seconds = (centiseconds % 6000) / 100;

  const hoursText = String(hours).padStart(4, '0');
  const secondsText = seconds.toFixed(2).padStart(5, '0');

  return `${hoursText}:${pad2(minutes)}:${secondsText}`;
}

export function formatScorm12InteractionTime(date = new Date()): string {
  return [
    pad2(date.getHours()),
    pad2(date.getMinutes()),
    pad2(date.getSeconds()),
  ].join(':');
}
