import { adminFirestore } from './firebaseRuntime';
import { timeStage } from './requestTiming';

/** Read only this recipient's roster records, rather than every tenant. */
export async function invitationCandidates(email: string): Promise<Array<{ organization: FirebaseFirestore.DocumentSnapshot; members: { docs: FirebaseFirestore.QueryDocumentSnapshot[] } }>> {
  try {
    const matches = await timeStage('invitation_recipient_query', () => adminFirestore.collectionGroup('members').where('email', '==', email).get());
    const byOrganization = new Map<string, FirebaseFirestore.QueryDocumentSnapshot[]>();
    for (const member of matches.docs) {
      const parts = member.ref.path.split('/');
      if (parts.length !== 4 || parts[0] !== 'organizations' || parts[2] !== 'members') continue;
      const list = byOrganization.get(parts[1]) || [];
      list.push(member);
      byOrganization.set(parts[1], list);
    }
    return Promise.all([...byOrganization].sort(([a], [b]) => a.localeCompare(b)).map(async ([id, docs]) => ({
      organization: await adminFirestore.collection('organizations').doc(id).get(), members: { docs },
    })));
  } catch (error: any) {
    // Preserve sign-in while an existing email collection-group index builds.
    // Other database failures must remain failures, not an empty invitation.
    if (error?.code !== 9 && error?.code !== 'failed-precondition') throw error;
    const organizations = await adminFirestore.collection('organizations').get();
    return Promise.all(organizations.docs.map(async organization => ({ organization,
      members: await organization.ref.collection('members').where('email', '==', email).get(),
    })));
  }
}
