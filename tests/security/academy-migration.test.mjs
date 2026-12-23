import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { migrateLearningData } from '../../scripts/migrate-academy-data.mjs';

test('copy preserves nested attempts, isolates business data and preserves destination edits', async () => {
  if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || ''))
    throw Error('Local emulator required');
  const app = initializeApp({ projectId: 'demo-academy-copy' }, 'copy-test');
  try {
    const source = getFirestore(app),
      target = getFirestore(app, 'academy');
    await source
      .doc('users/student')
      .set({
        learnerClassLevel: 7,
        accountRole: 'platform_admin',
        credits: 1200,
      });
    const progress = {
      completedActivityIds: ['loops'],
      updatedAt: Timestamp.now(),
    };
    await source.doc('pythonLabProfiles/student').set(progress);
    await source
      .doc('pythonLabProfiles/student/attempts/one')
      .set({ passed: true });
    const preview = await migrateLearningData(source, target);
    assert.equal(preview.missing, 3);
    assert.equal(
      (await target.doc('pythonLabProfiles/student').get()).exists,
      false,
    );
    assert.equal((await migrateLearningData(source, target, true)).copied, 3);
    assert.equal(
      (await migrateLearningData(source, target, true)).identical,
      3,
    );
    assert.deepEqual(
      (await target.doc('academyLearningPreferences/student').get()).data(),
      { learnerClassLevel: 7 },
    );
    assert.equal((await target.doc('users/student').get()).exists, false);
    await target
      .doc('pythonLabProfiles/student')
      .update({ completedActivityIds: ['loops', 'functions'] });
    assert.equal(
      (await migrateLearningData(source, target, true)).conflicts,
      1,
    );
    assert.deepEqual(
      (await source.doc('pythonLabProfiles/student').get()).data(),
      progress,
    );
    assert.deepEqual(
      (await target.doc('pythonLabProfiles/student').get()).data()
        .completedActivityIds,
      ['loops', 'functions'],
    );
  } finally {
    await deleteApp(app);
  }
});
