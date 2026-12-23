import { getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import type { Express, Response } from 'express';
import { createAccountStore } from '../../../../services/accounts/store';
import { authenticateServerUser, type AuthenticatedRequest } from './rbacMiddleware';
import firebaseConfig from '../../../../firebase-applet-config.json';

export function sharedAccounts() {
  const app = getApps()[0];
  return createAccountStore(getFirestore(app), product => getFirestore(app, product === 'academy' ? 'academy' : (firebaseConfig as Record<string, any>).firestoreDatabaseId || '(default)'));
}
export function registerSharedAccountRoutes(app: Express) {
  const handle = (fn: (req: AuthenticatedRequest) => Promise<unknown>) => async (req: AuthenticatedRequest, res: Response) => {
    res.set('Cache-Control', 'private, no-store');
    try { res.json(await fn(req)); }
    catch (error) { res.status((error as {status?:number}).status || 503).json({ message: (error as {status?:number}).status ? (error as Error).message : 'Shared account settings are temporarily unavailable.' }); }
  };
  app.get('/api/account/shared-profile', authenticateServerUser, handle(async req => ({ profile: await sharedAccounts().profile(req.user!, req.accountProfile || {}) })));
  app.post('/api/account/shared-profile', authenticateServerUser, handle(async req => ({ profile: await sharedAccounts().update(req.user!, req.body || {}) })));
  app.get('/api/account/billing-overview', authenticateServerUser, handle(async req => ({ products: await sharedAccounts().billing(req.user!), contact: await sharedAccounts().billingContact(req.user!) })));
}
