import type { Express, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { authenticateServerUser, type AuthenticatedRequest } from './rbacMiddleware';
import { adminAuth, adminFirestore } from './firebaseRuntime';
import { assertAccountActive, assertTenantActive } from './accountStatus';
import { getActiveOrganizationMembership } from './organizationAccess';
import { lessonAssignedEmail, sendEmail } from './emailTemplates';
import { assignmentId, LESSON_ASSIGNMENTS } from './lessonAssignments';

export function registerLessonAssignmentRoutes(app: Express) {
  const handle = async (req: AuthenticatedRequest, res: Response) => {
    try {
      const actor = req.user!;
      const deploymentId = String(req.params.deploymentId || '');
      const deploymentRef = adminFirestore.collection('publishedVideoDeployments').doc(deploymentId);
      const deployment = (await deploymentRef.get()).data();
      if (!deployment || deployment.status !== 'published') return res.status(404).json({ message: 'Publish the lesson before assigning it.' });
      if (!['platform_admin', 'individual_creator', 'organization_creator', 'organization_admin'].includes(actor.role)) return res.status(403).json({ message: 'You cannot assign lessons.' });
      if (actor.role !== 'platform_admin') {
        if (deployment.orgId) {
          if (!['organization_creator', 'organization_admin'].includes(actor.role)) return res.status(403).json({ message: 'Use your organization creator account to assign organization lessons.' });
          const member = await getActiveOrganizationMembership(deployment.orgId, actor);
          if (!member || !['organization_creator', 'organization_admin'].includes(member.role)) return res.status(403).json({ message: 'You cannot assign this lesson.' });
          if (actor.role === 'organization_creator' && deployment.ownerUid !== actor.uid) return res.status(403).json({ message: 'You can only manage assignments for your own lessons.' });
        } else if (actor.role !== 'individual_creator' || deployment.ownerUid !== actor.uid) return res.status(403).json({ message: 'You cannot assign this lesson.' });
      }
      if (deployment.orgId) {
        await assertTenantActive(deployment.orgId);
        const organization = await adminFirestore.collection('organizations').doc(deployment.orgId).get();
        if (!organization.exists || organization.data()?.archivedAt) return res.status(403).json({ message: 'This workspace is unavailable.' });
      }
      if (req.method === 'GET' && !req.query?.email) {
        const assignments = await adminFirestore.collection(LESSON_ASSIGNMENTS).where('deploymentId', '==', deploymentId).get();
        return res.json({ assignments: assignments.docs.map(doc => ({ id: doc.id, learnerEmail: doc.data().learnerEmail, notificationStatus: doc.data().notificationStatus, assignedAt: doc.data().assignedAt })) });
      }
      const emailInput = req.method === 'GET' ? req.query?.email : req.body?.email;
      if (typeof emailInput !== 'string') return res.status(400).json({ message: 'Choose one existing learner email.' });
      const email = emailInput.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ message: 'Enter a valid learner email.' });
      let learner;
      try { learner = await adminAuth.getUserByEmail(email); }
      catch (error) { if ((error as { code?: string }).code === 'auth/user-not-found') return res.status(404).json({ message: 'No existing learner has this email. Use a lesson invitation for a new learner.' }); throw error; }
      const profile = (await adminFirestore.collection('users').doc(learner.uid).get()).data();
      if (!profile || learner.disabled || profile.onboardingCompleted === false) return res.status(409).json({ message: 'The learner must have an active account and complete setup first.' });
      await assertAccountActive(learner.uid, profile);
      const orgMember = profile.accountScope === 'organization' && profile.orgId ? await getActiveOrganizationMembership(profile.orgId, { uid: learner.uid, email }) : null;
      const isLearner = profile.accountScope === 'organization' ? orgMember?.role === 'organization_learner' : profile.accountScope !== 'platform' && (profile.persona === 'student' || profile.accountRole === 'individual_learner');
      if (!isLearner) return res.status(409).json({ message: 'This account is not an active learner.' });
      const learnerScope = orgMember ? 'organization' : 'individual';
      if (deployment.orgId ? orgMember?.orgId !== deployment.orgId : learnerScope !== 'individual') return res.status(403).json({ message: deployment.orgId ? 'Choose an active learner from this lesson organization.' : 'Choose an individual learner for this individual lesson.' });
      const learnerDetails = { uid: learner.uid, name: String(profile.displayName || profile.name || learner.displayName || ''), email, scope: learnerScope, role: orgMember?.role || 'individual_learner', organizationId: orgMember?.orgId || null, organizationName: orgMember?.name || null, status: 'active' };
      if (req.method === 'GET') return res.json({ learner: learnerDetails });
      if (req.body?.learnerUid && req.body.learnerUid !== learner.uid) return res.status(409).json({ message: 'The selected learner changed. Look up the email again.' });
      const ref = adminFirestore.collection(LESSON_ASSIGNMENTS).doc(assignmentId(deploymentId, learner.uid));
      const now = Date.now();
      const deliveryId = randomUUID();
      const shouldNotify = await adminFirestore.runTransaction(async tx => {
        const [current, published] = await Promise.all([tx.get(ref), tx.get(deploymentRef)]);
        if (published.data()?.status !== 'published') throw Object.assign(new Error('This lesson is no longer published.'), { status: 409 });
        const previous = current.data();
        if (previous?.status === 'active' && (previous.notificationStatus === 'sent' || previous.notificationStatus === 'pending' && now - previous.notificationAttemptAt < 60000)) return false;
        tx.set(ref, { deploymentId, projectId: deployment.projectId, ownerUid: deployment.ownerUid, orgId: deployment.orgId || null, learnerUid: learner.uid, learnerEmail: email, learnerName: learnerDetails.name, assignedByUid: previous?.status === 'active' ? previous.assignedByUid || actor.uid : actor.uid, assignedByName: previous?.status === 'active' ? previous.assignedByName || (previous.assignedByUid && previous.assignedByUid !== actor.uid ? '' : actor.displayName || actor.email || '') : actor.displayName || actor.email || '', assignedAt: previous?.assignedAt || now, status: 'active', notificationStatus: 'pending', notificationAttemptAt: now, deliveryId });
        return true;
      });
      if (shouldNotify) {
        let notificationStatus = 'sent';
        try {
          const origin = String(process.env.APP_ORIGIN || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
          const dashboardUrl = `${origin}${orgMember ? '/app/org/learn' : '/app/learn'}`;
          await sendEmail({ ...lessonAssignedEmail({ lessonTitle: String(deployment.manifest?.project?.title || 'Your lesson'), assignedBy: actor.displayName || 'Your lesson creator', dashboardUrl }), to: email });
        } catch (error) { console.error('Assignment notification failed:', error); notificationStatus = 'failed'; }
        await adminFirestore.runTransaction(async tx => { const current = await tx.get(ref); if (current.data()?.deliveryId === deliveryId) tx.update(ref, { notificationStatus }); });
      }
      const assignment = (await ref.get()).data()!;
      return res.json({ assigned: true, notificationStatus: assignment.notificationStatus, message: assignment.notificationStatus === 'failed' ? 'Lesson assigned. Email failed; retry the notification below.' : 'Lesson assigned and available on the learner dashboard.' });
    } catch (error) {
      const status = Number((error as { status?: number }).status) || 500;
      console.error('Lesson assignment failed:', error);
      return res.status(status).json({ message: status === 403 ? 'Account or workspace access is suspended.' : status === 409 ? (error as Error).message : 'Unable to assign this lesson. Please retry.' });
    }
  };
  app.get('/api/deployments/:deploymentId/assignments', authenticateServerUser, handle);
  app.post('/api/deployments/:deploymentId/assignments', authenticateServerUser, handle);
}
