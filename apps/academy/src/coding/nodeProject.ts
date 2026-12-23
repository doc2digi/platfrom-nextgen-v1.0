import { codingFiles, validateCodingFilename, type CodingWorkspaceDocument } from '../../../../packages/domain/src/coding/types';

export function nodeProjectFiles(document: CodingWorkspaceDocument) {
  const files = codingFiles(document, 'nodejs');
  if (!Object.hasOwn(files, 'package.json')) files['package.json'] = JSON.stringify({ name: 'vlearn-practice', version: '1.0.0', type: /^\s*(?:import\s|export\s)/m.test(files['index.js']) ? 'module' : 'commonjs', scripts: { start: 'node index.js' } });
  return files;
}

export function syncNodeProject(document: CodingWorkspaceDocument, snapshot: Record<string, string>): CodingWorkspaceDocument {
  const files = Object.fromEntries(Object.entries(snapshot).filter(([name, value]) => typeof value === 'string' && !name.startsWith('node_modules/') && !validateCodingFilename(name, 'nodejs')));
  if (typeof files['index.js'] !== 'string') throw new Error('The Node project must contain index.js.');
  if (Object.keys(files).length > 20 || Object.values(files).some(source => source.length > 50000) || Object.values(files).reduce((sum, source) => sum + source.length, 0) > 250000) throw new Error('Node edits exceed the workspace file or size limits.');
  const { 'index.js': main, ...additional } = files;
  return { ...document, files: { ...document.files, nodejs: main }, additionalFiles: { ...document.additionalFiles, nodejs: additional } };
}