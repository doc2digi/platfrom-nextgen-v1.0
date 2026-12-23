import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { getApp } from 'firebase-admin/app';
import { adminFirestore } from '../packages/infrastructure/src/server/firebaseRuntime';

const credential = getApp().options.credential;
if (!credential) throw new Error('Configured Firebase Admin credential is required.');
const project = JSON.parse(await readFile(new URL('../firebase-applet-config.json', import.meta.url), 'utf8')).projectId;
const databasePath = `projects/${project}/databases/${adminFirestore.databaseId}`;
async function call(path: string, init: RequestInit = {}) {
  const { access_token } = await credential!.getAccessToken();
  const response = await fetch(`https://firestore.googleapis.com/v1/${path}`, {
    ...init, headers: { Authorization: `Bearer ${access_token}`, 'Content-Type': 'application/json' },
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error?.message || `Firestore Admin API failed (${response.status})`);
  return body;
}
const database = await call(databasePath);
console.log(JSON.stringify({ database: database.name, edition: database.databaseEdition, location: database.locationId }));
const definitions = JSON.parse(await readFile(new URL('../firestore.indexes.json', import.meta.url), 'utf8'));
const wanted = definitions.indexes.find((index: any) => index.collectionGroup === 'publishedVideoDeployments'
  && index.fields.some((field: any) => field.fieldPath === 'createdAt'));
if (!wanted) throw new Error('Lesson pagination index definition is missing.');
const parent = `${databasePath}/collectionGroups/publishedVideoDeployments/indexes`;
let pageToken: string | undefined;
let existing: any;
do {
  const page = await call(`${parent}${pageToken ? `?pageToken=${encodeURIComponent(pageToken)}` : ''}`);
  existing = page.indexes?.find((index: any) => index.queryScope === wanted.queryScope && JSON.stringify(index.fields) === JSON.stringify(wanted.fields));
  pageToken = page.nextPageToken;
} while (!existing && pageToken);
if (existing) console.log(JSON.stringify({ index: existing.name, state: existing.state }));
else if (process.argv.includes('--create')) {
  const operation = await call(parent, { method: 'POST', body: JSON.stringify({ queryScope: wanted.queryScope, fields: wanted.fields }) });
  console.log(JSON.stringify({ operation: operation.name, done: operation.done || false }));
} else console.log('Index missing. Run with --create to create only the lesson pagination index.');
await adminFirestore.terminate();
