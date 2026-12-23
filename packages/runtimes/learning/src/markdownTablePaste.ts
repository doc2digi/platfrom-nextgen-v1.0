export function normalizeMarkdownTable(value: string) {
  if (!value.includes('\\n') || !value.trimStart().startsWith('|')) return value;
  const normalized = value.replace(/\|[ \t]*(?:\\r\\n|\\n)[ \t]*(?=\|)/g, '|\n');
  const rows = normalized.trim().split(/\r?\n/);
  const separator = /^\|(?:[ \t]*:?-+:?[ \t]*\|)+$/;
  return rows.length >= 2 && separator.test(rows[1].trim()) &&
    rows.every(row => /^\|.*\|$/.test(row.trim())) ? normalized : value;
}
