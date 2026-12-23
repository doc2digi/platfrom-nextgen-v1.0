import { adminAuth } from './firebaseRuntime';

/** Provision an identity once. Product membership is decided by the product database. */
export async function ensureProductIdentity(email: string, displayName: string) {
  try {
    return await adminAuth.createUser({ email, displayName });
  } catch (error) {
    if ((error as { code?: string }).code !== 'auth/email-already-exists') throw error;
    return adminAuth.getUserByEmail(email);
  }
}
