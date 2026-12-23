import type { Express } from 'express';
import { adminFirestore } from './firebaseRuntime';
import { authenticateServerUser, type AuthenticatedRequest } from './rbacMiddleware';
import { timeStage } from './requestTiming';

export function registerLessonAssignmentReporting(app: Express) {
  app.get('/api/lesson-assignment-report', authenticateServerUser, async (req: AuthenticatedRequest, res) => {
    const actor = req.user!;
    if (!['platform_admin', 'organization_admin', 'organization_creator', 'individual_creator'].includes(actor.role)) return res.status(403).json({ message: 'Creator or administrator access is required.' });
    if (actor.role.startsWith('organization_') && !actor.orgId) return res.status(403).json({ message: 'An active organization is required.' });
    try {
      const scoped = (collection: string) => {
        const query = adminFirestore.collection(collection);
        return actor.role === 'platform_admin' ? query : actor.role === 'organization_admin'
          ? query.where('orgId', '==', actor.orgId!) : query.where('ownerUid', '==', actor.uid);
      };
      const [deployments, assignments, invitations] = await timeStage('assignment_report', () => Promise.all([
        scoped('publishedVideoDeployments').select('ownerUid', 'orgId', 'projectId', 'status', 'creatorName', 'manifest.project.title', 'manifest.project.versionLabel').get(),
        scoped('lessonAssignments').select('deploymentId', 'orgId', 'learnerUid', 'learnerEmail', 'learnerName', 'status', 'assignedByUid', 'assignedByName', 'assignedAt').get(),
        scoped('publishedVideoInvites').select('deploymentId', 'orgId', 'learnerUid', 'recipientEmail', 'recipientName', 'status', 'expiresAt', 'assignedByUid', 'assignedByName', 'createdAt').get(),
      ]));
      const inScope = (data: FirebaseFirestore.DocumentData) => actor.role === 'platform_admin' ||
        (actor.role === 'organization_admin' ? data.orgId === actor.orgId : data.ownerUid === actor.uid && (actor.role === 'organization_creator' ? data.orgId === actor.orgId : !data.orgId));
      const lessons = deployments.docs.filter(doc => inScope(doc.data())).map(doc => ({ id: doc.id, data: doc.data() }));
      const assignmentByLesson = new Map<string, FirebaseFirestore.DocumentData[]>();
      const inviteByLesson = new Map<string, FirebaseFirestore.DocumentData[]>();
      for (const doc of assignments.docs) {
        const data = doc.data(); if (data.status !== 'active') continue;
        const rows = assignmentByLesson.get(data.deploymentId) || []; rows.push(data); assignmentByLesson.set(data.deploymentId, rows);
      }
      for (const doc of invitations.docs) {
        const data = doc.data(); if (!(data.status === 'redeemed' || data.status === 'sent' && Number(data.expiresAt) > Date.now())) continue;
        const rows = inviteByLesson.get(data.deploymentId) || []; rows.push(data); inviteByLesson.set(data.deploymentId, rows);
      }
      const identities = [...new Set(lessons.flatMap(({ id, data }) => [String(data.ownerUid || ''), ...(assignmentByLesson.get(id) || []).map(row => String(row.assignedByUid || '')), ...(inviteByLesson.get(id) || []).map(row => String(row.assignedByUid || ''))]).filter(Boolean))];
      const people = new Map<string, string>();
      // Bounded batches and field masks avoid loading entire user profiles or
      // issuing a separate database request for every learner/lesson row.
      for (let offset = 0; offset < identities.length; offset += 100) {
        const snapshots = await adminFirestore.getAll(...identities.slice(offset, offset + 100).map(uid => adminFirestore.collection('users').doc(uid)), { fieldMask: ['displayName', 'name'] });
        snapshots.forEach(doc => people.set(doc.id, String(doc.data()?.displayName || doc.data()?.name || '')));
      }
      const name = (uid: string, fallback: string) => people.get(uid) || fallback;
      const organizationIds = [...new Set(lessons.map(({ data }) => String(data.orgId || '')).filter(Boolean))];
      const organizationNames = new Map<string, string>();
      for (let offset = 0; offset < organizationIds.length; offset += 100) {
        const snapshots = await adminFirestore.getAll(...organizationIds.slice(offset, offset + 100).map(id => adminFirestore.collection('organizations').doc(id)), { fieldMask: ['name', 'branding.orgName'] });
        snapshots.forEach(doc => organizationNames.set(doc.id, String(doc.data()?.name || doc.data()?.branding?.orgName || 'Organization unavailable')));
      }
      const report = await Promise.all(lessons.map(async ({ id, data }) => {
        const roster = new Map<string, { uid: string; email: string; name: string; assignedBy: string; assignedAt: number; status: 'assigned' | 'invited' }>();
        const directRows = assignmentByLesson.get(id) || [];
        const inviteRows = inviteByLesson.get(id) || [];
        const identityByEmail = new Map([...inviteRows, ...directRows].filter(row => row.learnerUid).map(row => [String(row.learnerEmail || row.recipientEmail || '').toLowerCase(), String(row.learnerUid)]));
        const directIdentities = new Set<string>();
        const add = (row: FirebaseFirestore.DocumentData, direct: boolean) => {
          if ((row.orgId || '') !== (data.orgId || '')) return;
          const email = String(row.learnerEmail || row.recipientEmail || '').toLowerCase();
          const key = String(row.learnerUid || identityByEmail.get(email) || email); if (!key) return;
          const status: 'assigned' | 'invited' = direct || row.status === 'redeemed' ? 'assigned' : 'invited';
          const assignedBy = String(row.assignedByName || name(String(row.assignedByUid || ''), 'Assignment source unavailable'));
          const value = { uid: String(row.learnerUid || ''), email, name: String(row.learnerName || row.recipientName || email || 'Learner'), assignedBy, assignedAt: Number(row.assignedAt || row.createdAt || 0), status };
          const previous = roster.get(key);
          if (direct && !directIdentities.has(key) || !previous || previous.status === 'invited' && status === 'assigned' || previous.status === status && value.assignedAt > previous.assignedAt) roster.set(key, value);
          if (direct) directIdentities.add(key);
        };
        inviteRows.forEach(row => add(row, false));
        directRows.forEach(row => add(row, true));
        const learners = [...roster.values()].sort((a, b) => a.name.localeCompare(b.name));
        return { deploymentId: id, projectId: String(data.projectId || ''), title: String(data.manifest?.project?.title || 'Untitled lesson'), versionLabel: String(data.manifest?.project?.versionLabel || '1.0'), status: String(data.status || ''), creatorUid: String(data.ownerUid || ''), creatorName: name(String(data.ownerUid || ''), String(data.creatorName || 'Creator unavailable')), organizationId: String(data.orgId || ''), organizationName: organizationNames.get(String(data.orgId || '')) || '', assignedCount: learners.filter(row => row.status === 'assigned').length, invitedCount: learners.filter(row => row.status === 'invited').length, learners };
      }));
      res.setHeader('Cache-Control', 'private, no-store');
      return res.json({ lessons: report.sort((a, b) => a.creatorName.localeCompare(b.creatorName) || a.title.localeCompare(b.title)), scope: actor.role === 'platform_admin' ? 'platform' : actor.role === 'organization_admin' ? 'organization' : 'creator' });
    } catch (error) {
      console.error('Assignment report failed:', error);
      return res.status(500).json({ message: 'Unable to load lesson assignments. Please retry.' });
    }
  });
}
