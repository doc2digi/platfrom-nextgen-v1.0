export const CODE_LANGUAGES = ['python', 'html', 'css', 'javascript', 'nodejs'] as const;
export type CodeLanguage = typeof CODE_LANGUAGES[number];
export interface CodingWorkspaceDocument { schemaVersion: 1; language: CodeLanguage; files: Record<CodeLanguage, string>; additionalFiles?: Partial<Record<CodeLanguage, Record<string, string>>>; }
export const CODE_MAIN_FILES: Record<CodeLanguage, string> = { python: 'main.py', html: 'index.html', css: 'styles.css', javascript: 'main.js', nodejs: 'index.js' };
export function codingFiles(document: CodingWorkspaceDocument, language: CodeLanguage): Record<string, string> {
  return { ...document.additionalFiles?.[language], [CODE_MAIN_FILES[language]]: document.files[language] };
}
export function validateCodingFilename(name: string, language: CodeLanguage): string | null {
  if (!name || name.length > 120 || !/^[A-Za-z0-9_][A-Za-z0-9_.\/-]*$/.test(name) || name.split('/').some(part => !part || part === '.' || part === '..' || ['__proto__', 'prototype', 'constructor'].includes(part))) return 'Use a relative file name such as helpers.py or utils/helpers.js.';
  const extensions: Record<CodeLanguage, RegExp> = { python: /\.(py|txt|json)$/i, javascript: /\.(js|mjs|json)$/i, nodejs: /\.(js|mjs|cjs|json|txt)$/i, html: /\.html?$/i, css: /\.css$/i };
  if (!extensions[language].test(name)) return `Choose a file extension supported by ${CODE_LABELS[language]}.`;
  return null;
}
export const CODE_LABELS: Record<CodeLanguage, string> = { python: 'Python', html: 'HTML', css: 'CSS', javascript: 'JavaScript', nodejs: 'Node.js' };
export function createCodingWorkspace(language: CodeLanguage = 'javascript', source?: string): CodingWorkspaceDocument {
  const files = { python: 'print("Hello, learner!")', html: '<h1>Hello, learner!</h1>', css: 'h1 { color: #047857; }', javascript: 'console.log("Hello, learner!");', nodejs: 'console.log("Hello from Node.js");' };
  if (source !== undefined) files[language] = source;
  return { schemaVersion: 1, language, files };
}
