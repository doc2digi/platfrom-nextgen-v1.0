import { readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const artifacts = [
  'dist',
  'build',
  'coverage',
  'playwright-report',
  'test-results',
  'firebase-debug.log',
  'firestore-debug.log',
];
const directories = [root];

for (const workspace of ['apps', 'packages', 'services', 'functions']) {
  const parent = path.join(root, workspace);
  const entries = await readdir(parent, { withFileTypes: true }).catch((error) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  directories.push(...entries.filter((entry) => entry.isDirectory()).map((entry) => path.join(parent, entry.name)));
}

for (const directory of directories) {
  for (const artifact of artifacts) {
    const target = path.resolve(directory, artifact);
    const relative = path.relative(root, target);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
      throw new Error(`Refusing to remove a path outside the repository: ${target}`);
    }
    await rm(target, { recursive: true, force: true });
  }
}

console.log('Removed generated builds, test reports, and Firebase debug logs.');
