import { ensureProductIdentity } from './productIdentity';
import type { AccountRole } from '../../../domain/src/auth/accountAccess';
import { adminAuth, adminFirestore } from './firebaseRuntime';
import { sendEmail, passwordlessWelcomeEmail } from './emailTemplates';
export async function sendCreatedUserWelcome(uid: string, signInUrl?: string) {
  const user = await adminAuth.getUser(uid);
  const profileRef = adminFirestore.collection('users').doc(uid);
  const profile = (await profileRef.get()).data() || {};
  const invitation = profile.pendingMembership;
  const orgId = invitation?.orgId || profile.orgId;
  const organization = orgId ? (await adminFirestore.collection('organizations').doc(orgId).get()).data() : null;
  await profileRef.set({ welcomeEmailStatus: 'pending' }, { merge: true });
  try {
    const origin = String(process.env.APP_ORIGIN || process.env.APP_PUBLIC_URL || 'https://vlearn.cogverseai.com').replace(/\/$/, '');
    await sendEmail(passwordlessWelcomeEmail({ name: user.displayName || 'there', email: user.email!, role: invitation?.role || profile.accountRole, organizationName: organization?.name, pendingInvitation: Boolean(invitation), signInUrl: signInUrl || `${origin}/auth/sign-in` }));
    await profileRef.set({ welcomeEmailStatus: 'sent' }, { merge: true }); return true;
  } catch { await profileRef.set({ welcomeEmailStatus: 'failed' }, { merge: true }); return false; }
}
export async function sendInvitationWelcome(input: { email: string; name: string; role: AccountRole; orgId?: string; invitationScope: string; signInUrl: string }): Promise<boolean> {
  const user = await ensureProductIdentity(input.email, input.name || input.email.split('@')[0]);
  const profileRef = adminFirestore.collection('users').doc(user.uid);
  if ((await profileRef.get()).data()) return false;
  const persona = input.role.endsWith('_learner') ? 'student' : 'educator';
  const organizationInvitation = Boolean(input.orgId);
  const initialRole = organizationInvitation ? (persona === 'student' ? 'individual_learner' : 'individual_creator') : input.role;
  try {
    await profileRef.create({ uid: user.uid, email: input.email, displayName: user.displayName, persona, accountRole: initialRole, accountScope: 'individual', ...(organizationInvitation ? { pendingMembership: { orgId: input.orgId, role: input.role, invitationScope: input.invitationScope } } : {}), onboardingCompleted: !organizationInvitation, credits: 0, subscriptionTier: 'free', exampleLessonsProvisioning: 'pending', invitationProvisioningScope: input.invitationScope, createdAt: new Date().toISOString() });
  } catch (error) {
    if ((error as {code?:number}).code === 6) return false;
    throw error;
  }
  await adminAuth.setCustomUserClaims(user.uid, { ...user.customClaims, role: initialRole, persona });
  if (!await sendCreatedUserWelcome(user.uid, input.signInUrl)) throw new Error('Welcome email delivery failed. Resend the invitation to retry.');
  return true;
}
