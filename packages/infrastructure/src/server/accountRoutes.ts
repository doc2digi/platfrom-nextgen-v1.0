import { NEW_PERSONAL_ACCOUNT_DEFAULTS } from './newAccountPolicy';
import { cleanName, validAccountName } from '../../../domain/src/auth/profileDetails';
import type { Express, Response } from 'express';
import { authenticateServerUser, type AuthenticatedRequest } from './rbacMiddleware';
import { adminFirestore } from './firebaseRuntime';
import { readCodingPreferences } from '../../../domain/src/coding/preferences';
import { isLearnerRole } from '../../../domain/src/auth/accountAccess';
import { registerSharedAccountRoutes, sharedAccounts } from './sharedAccount';

const USERS = 'users';

/**
 * Creates the canonical account document once. Role and scope come from the
 * authenticated server principal; the browser never submits either value.
 */
export function registerAccountRoutes(app: Express) {
  registerSharedAccountRoutes(app);
  app.use('/api/account', authenticateServerUser);
  app.post('/api/account/coding-preferences', async (req: AuthenticatedRequest, res: Response) => {
    const preferences = readCodingPreferences(req.body);
    if (!preferences) return res.status(400).json({ message: 'Choose a valid role, Python experience, learning approach and language.' });
    const actor = req.user!;
    try {
      const ref = adminFirestore.collection(USERS).doc(actor.uid);
      const saved = await adminFirestore.runTransaction(async tx => {
        const snapshot = await tx.get(ref);
        if (!snapshot.exists) return false;
        tx.update(ref, { codingPreferences: preferences });
        return true;
      });
      if (!saved) return res.status(409).json({ message: 'Complete your account profile first.' });
      return res.json({ preferences });
    } catch { return res.status(503).json({ message: 'Unable to save your coding preferences. Please try again.' }); }
  });
  app.post('/api/account/details', async (req: AuthenticatedRequest, res: Response) => {
    const displayName = cleanName(req.body?.displayName);
    const fullName = cleanName(req.body?.fullName);
    const phoneNumber = typeof req.body?.phoneNumber === 'string' ? req.body.phoneNumber.trim() : '';
    if (!validAccountName(displayName)) return res.status(400).json({ field: 'displayName', message: 'Enter a valid display name using letters, spaces, apostrophes or hyphens. Do not use an email address.' });
    if (fullName && !validAccountName(fullName)) return res.status(400).json({ field: 'fullName', message: 'Enter a valid certificate name using letters, spaces, apostrophes or hyphens, or leave it blank. Do not use an email address.' });
    if (phoneNumber && !/^\+?[\d ()\-.]{7,25}$/.test(phoneNumber)) return res.status(400).json({ field: 'phoneNumber', message: 'Enter a valid phone number or leave it blank.' });
    try {
      await sharedAccounts().update(req.user!, { displayName, phoneNumber });
      await adminFirestore.collection(USERS).doc(req.user!.uid).set({ displayName, fullName, fullNameConfirmed: Boolean(fullName && req.body?.fullNameConfirmed === true), phoneNumber, profileDetailsCompleted: true }, { merge: true });
      return res.json({ success: true });
    } catch { return res.status(500).json({ message: 'Unable to save your profile. Please retry.' }); }
  });

  app.post('/api/account/profile', async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user;
    if (!user?.uid) return res.status(401).json({ error: 'UNAUTHORIZED' });

    const profileRef = adminFirestore.collection(USERS).doc(user.uid);
    const snapshot = await profileRef.get();
    if (snapshot.exists) return res.json({ profile: snapshot.data() });

    const isPlatformAdmin = user.role === 'platform_admin';
    const personalDefaults = process.env.COGVERSE_PRODUCT === 'academy'
      ? { ...NEW_PERSONAL_ACCOUNT_DEFAULTS, persona: 'student', accountRole: 'individual_learner' }
      : NEW_PERSONAL_ACCOUNT_DEFAULTS;
    const imported = process.env.COGVERSE_PRODUCT === 'academy'
      ? (await adminFirestore.collection('academyLearningPreferences').doc(user.uid).get()).data() : undefined;
    const codingPreferences = readCodingPreferences(imported?.codingPreferences);
    const classLevel = imported?.learnerClassLevel;
    const profile = {
      uid: user.uid,
      email: user.email || '',
      displayName: user.displayName || user.email?.split('@')[0] || 'User',
      photoURL: '',
      ...personalDefaults,
      ...(codingPreferences ? { codingPreferences } : {}),
      ...(Number.isInteger(classLevel) && classLevel >= 6 && classLevel <= 12 ? {learnerClassLevel: classLevel} : {}),
      accountScope: isPlatformAdmin ? 'platform' : 'individual',
      accountRole: isPlatformAdmin
        ? 'platform_admin'
        : personalDefaults.accountRole,
      persona: personalDefaults.persona,
      createdAt: new Date().toISOString(),
      onboardingCompleted: isPlatformAdmin,
    };
    try {
      await profileRef.create(profile);
    } catch (error) {
      if ((error as {code?: number}).code !== 6) throw error;
      return res.json({profile:(await profileRef.get()).data()});
    }
    return res.status(201).json({ profile });
  });
  const savePersona = (complete: boolean) => async (req: AuthenticatedRequest, res: Response) => {
    const persona = req.body?.persona;
    if (persona !== 'student' && persona !== 'educator') return res.status(400).json({ message: 'Choose learner or teacher.' });
    try {
      const ref = adminFirestore.collection(USERS).doc(req.user!.uid);
      const profile = await adminFirestore.runTransaction(async tx => {
        const snapshot = await tx.get(ref);
        if (!snapshot.exists) return null;
        const current = snapshot.data()!;
        if (complete && process.env.COGVERSE_PRODUCT === 'academy') {
          if (current.onboardingCompleted || current.accountScope !== 'individual' || current.pendingMembership || current.accessStatus === 'suspended' || !['individual_learner', 'individual_creator'].includes(current.accountRole)) return current;
          const patch = { persona, accountRole: persona === 'student' ? 'individual_learner' : 'individual_creator', onboardingCompleted: true };
          tx.update(ref, patch);
          return { ...current, ...patch };
        }
        const patch = { persona, ...(complete ? { onboardingCompleted: true } : {}) };
        tx.update(ref, patch);
        return { ...snapshot.data(), ...patch };
      });
      if (!profile) return res.status(409).json({ message: 'Complete your account profile first.' });
      return res.json({ profile });
    } catch { return res.status(503).json({ message: 'Unable to update your Academy account. Please retry.' }); }
  };
  app.post('/api/account/persona', savePersona(false));
  app.post('/api/account/onboarding', savePersona(true));
}
