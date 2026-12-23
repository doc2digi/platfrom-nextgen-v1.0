export function getProgressFraction(current: number, total: number) {
  if (total === 0) return 0;
  return current / total;
}
