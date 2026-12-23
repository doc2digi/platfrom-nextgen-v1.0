import { auth } from './firebase';
import { OrganizationService } from './organizationService';

export type WorkspaceTeammate = { email: string; name: string; department: string };
export type FailedWorkspaceInvitation = WorkspaceTeammate & {
  orgId: string;
  organizationName: string;
  error: string;
};

const storageKey = () => `vlearn.workspaceInvitations.${auth.currentUser?.uid || 'signed-out'}`;
const memory = new Map<string, FailedWorkspaceInvitation[]>();

export function getWorkspaceInvitationFailures(orgId?: string): FailedWorkspaceInvitation[] {
  if (!auth.currentUser) return [];
  let saved: FailedWorkspaceInvitation[] = [];
  try { saved = JSON.parse(sessionStorage.getItem(storageKey()) || '[]'); } catch { saved = memory.get(storageKey()) || []; }
  if (!Array.isArray(saved)) return [];
  return saved.filter(item => item && typeof item.orgId === 'string' && typeof item.email === 'string' && (!orgId || item.orgId === orgId));
}

function saveFailure(item: FailedWorkspaceInvitation, error?: string, actorUid = auth.currentUser?.uid) {
  if (!actorUid || actorUid !== auth.currentUser?.uid) return;
  const others = getWorkspaceInvitationFailures().filter(saved => saved.orgId !== item.orgId || saved.email !== item.email);
  if (error) others.push({ ...item, error });
  memory.set(storageKey(), others);
  try { sessionStorage.setItem(storageKey(), JSON.stringify(others)); } catch { /* Keep recovery available in this tab when storage is disabled. */ }
}

export async function retryWorkspaceInvitation(item: FailedWorkspaceInvitation): Promise<boolean> {
  const actorUid = auth.currentUser?.uid;
  try {
    const members = await OrganizationService.fetchMembers(item.orgId);
    const existing = members.find(member => member.email.trim().toLowerCase() === item.email.trim().toLowerCase() && (member.status === 'active' || member.status === 'invited' || member.status === 'expired'));
    if (existing?.status === 'active' || (existing?.status === 'invited' && existing.invitationDeliveryStatus === 'sent' && (!existing.invitationExpiresAt || existing.invitationExpiresAt > Date.now()))) {
      saveFailure(item, undefined, actorUid);
      return true;
    }
    const result = existing
      ? await OrganizationService.resendMemberInvitation(item.orgId, existing.id)
      : await OrganizationService.inviteMember(item.orgId, { email: item.email, name: item.name, department: item.department, role: 'organization_creator' });
    if (!result.success) throw new Error(result.error || 'Unable to invite this teammate.');
    if (('emailSent' in result && result.emailSent === false) || result.member?.invitationDeliveryStatus === 'failed')
      throw new Error('Invitation saved, but the email could not be delivered. Retry to resend it.');
    saveFailure(item, undefined, actorUid);
    return true;
  } catch (error) {
    saveFailure(item, error instanceof Error ? error.message : 'Unable to invite this teammate.', actorUid);
    return false;
  }
}

/** Save each teammate before sending so navigation or a lost response preserves recovery. */
export async function inviteWorkspaceTeammates(orgId: string, organizationName: string, teammates: WorkspaceTeammate[]): Promise<void> {
  const items = teammates.map(teammate => ({ ...teammate, email: teammate.email.trim().toLowerCase(), orgId, organizationName, error: 'Invitation has not been confirmed. Retry to finish sending it.' }));
  for (const item of items) saveFailure(item, item.error);
  await Promise.allSettled(items.map(retryWorkspaceInvitation));
}
