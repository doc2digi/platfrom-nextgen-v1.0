import { adminFirestore } from './firebaseRuntime';
import { timeStage } from './requestTiming';

export const USER_DIRECTORY_FIELDS = ['email', 'displayName', 'accountScope', 'accountRole', 'orgId', 'persona', 'credits', 'accessStatus', 'passwordChangeRequired', 'welcomeEmailStatus', 'createdAt', 'removedAt'];
const memberFields = ['status', 'email', 'name', 'role', 'createdAt', 'invitedAt', 'invitationExpiresAt', 'acceptedByUid', 'joinedAt'];
const inviteFields = ['status', 'expiresAt', 'recipientEmail', 'recipientName', 'orgId', 'createdAt', 'deploymentId'];

export async function platformUserSummaries() {
  const snapshot = await timeStage('directory_users', () => adminFirestore.collection('users').limit(500).select(...USER_DIRECTORY_FIELDS).get());
  return snapshot.docs.filter(doc => !doc.data().removedAt).map(doc => {
    const data = doc.data();
    return { uid: doc.id, email: String(data.email || ''), displayName: String(data.displayName || data.email || 'Unnamed user'),
      accountScope: data.accountScope || 'individual', accountRole: data.accountRole || (data.persona === 'student' ? 'individual_learner' : 'individual_creator'),
      orgId: data.orgId || null, persona: data.persona || 'educator', credits: Number(data.credits || 0),
      status: data.accessStatus === 'suspended' ? 'suspended' : 'active', passwordChangeRequired: Boolean(data.passwordChangeRequired),
      welcomeEmailStatus: data.welcomeEmailStatus || null, createdAt: data.createdAt || null };
  });
}
async function organizationNames() {
  const snapshot = await timeStage('directory_organizations', () => adminFirestore.collection('organizations').orderBy('createdAt', 'desc').limit(200).select('name').get());
  return snapshot.docs.map(doc => ({ id: doc.id, name: String(doc.data().name || 'Unnamed organization') }));
}
export async function platformUserDirectory() {
  const [users, organizations] = await Promise.all([platformUserSummaries(), organizationNames()]);
  return { users, organizations };
}
export async function platformActiveInvitations(includeHistory = false) {
  const lessonInvites = adminFirestore.collection('publishedVideoInvites');
  const now = Date.now();
  const [organizations, members, invites] = await Promise.all([
    organizationNames(),
    // Keep the existing roster semantics without requiring a new collection-
    // group status index. Only invitation display fields are transferred.
    timeStage('directory_member_invitations', () => adminFirestore.collectionGroup('members').select(...memberFields).get()),
    timeStage('directory_lesson_invitations', () => (includeHistory ? lessonInvites : lessonInvites.where('status', '==', 'sent')).select(...inviteFields).get()),
  ]);
  const names = new Map(organizations.map(org => [org.id, org.name]));
  return [
    ...members.docs.filter(doc => {
      const data = doc.data();
      if (!includeHistory) return data.status === 'invited';
      return ['invited', 'expired', 'revoked'].includes(data.status) ||
        Boolean(data.acceptedByUid || (data.invitedAt && data.joinedAt));
    }).map(doc => {
      const data = doc.data(); const id = doc.ref.parent.parent?.id || '';
      return { id: doc.id, type: 'organization' as const, email: String(data.email || ''), name: String(data.name || data.email || 'Invited user'),
        role: String(data.role || 'organization_learner'), organizationId: id, organizationName: names.get(id) || id || 'Organization', status: data.status === 'invited' ? (data.invitationExpiresAt != null && Number(data.invitationExpiresAt) <= now ? 'expired' : 'invited')
          : ['expired', 'revoked'].includes(data.status) ? data.status : 'accepted', createdAt: Number(data.createdAt || data.invitedAt || 0) };
    }),
    ...invites.docs.filter(doc => includeHistory || (doc.data().status === 'sent' && Number(doc.data().expiresAt || 0) > now)).map(doc => {
      const data = doc.data(); const id = String(data.orgId || '');
      return { id: doc.id, type: 'lesson' as const, email: String(data.recipientEmail || ''), name: String(data.recipientName || data.recipientEmail || 'Invited learner'),
        role: 'organization_learner', organizationId: id, organizationName: names.get(id) || id || 'Personal lesson', status: ['sent', 'pending'].includes(data.status) && Number(data.expiresAt || 0) <= now ? 'expired' : String(data.status || 'unknown'), createdAt: Number(data.createdAt || 0), deploymentId: String(data.deploymentId || '') };
    }),
  ].sort((a, b) => b.createdAt - a.createdAt).slice(0, 1000);
}
