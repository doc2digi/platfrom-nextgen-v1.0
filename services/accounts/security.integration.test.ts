// @vitest-environment node
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { readFile } from 'node:fs/promises';
import { initializeTestEnvironment, assertFails, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc } from 'firebase/firestore';
describe.skipIf(!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || ''))('Shared account collections are server-only', () => {
  let environment: RulesTestEnvironment;
  beforeAll(async () => {
    const [host, port] = process.env.FIRESTORE_EMULATOR_HOST!.split(':');
    environment = await initializeTestEnvironment({ projectId: 'demo-cogverse-account-rules', firestore: { host, port: Number(port), rules: await readFile('firestore.rules', 'utf8') } });
  }, 30000);
  afterAll(async () => environment?.cleanup());
  test('even a Firebase administrator claim cannot directly read or write shared profiles, financial contacts or grants', async () => {
    const db = environment.authenticatedContext('person', { email_verified: true, role: 'platform_admin' }).firestore();
    for (const name of ['cogverseAccounts', 'cogverseBillingCustomers', 'cogverseAccountAudit', 'ssoGrants']) {
      await assertFails(getDoc(doc(db, name, 'person')));
      await assertFails(setDoc(doc(db, name, 'person'), { role: 'platform_admin' }));
    }
  });
});
