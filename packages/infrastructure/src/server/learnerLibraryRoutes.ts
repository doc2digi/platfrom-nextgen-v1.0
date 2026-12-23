import { hasDirectLessonAssignment, LESSON_ASSIGNMENTS, assignmentId } from './lessonAssignments';
import { createHash } from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { isAuthTokenError, requireAuthenticatedUser, authErrorStatus } from './auth';
import { adminFirestore } from './firebaseRuntime';
import { countLearnerStart, entitlementError, workspaceForCreator } from './entitlements';
import { publicDeployment } from './publishedDeployment';
import type { PublishedDeployment } from '../../../domain/src/deployment';
import { timeStage } from './requestTiming';
import { provisionExampleLessons } from './exampleLessons';

const DEPLOYMENTS = 'publishedVideoDeployments';
const SESSIONS = 'publishedVideoLearnerSessions';
const INVITES = 'publishedVideoInvites';
const libraryDeploymentFields = ['exampleLearnerUid', 'ownerUid', 'creatorName', 'projectId', 'orgId', 'status', 'learnerVisibility', 'manifest.project.title', 'manifest.project.versionLabel', 'manifest.media.duration', 'manifest.certification.enabled', 'manifest.playback.sequentialViewing', 'projectSnapshot.aiTutorEnabled', 'projectSnapshot.publishing.learnerExperience.showAskAI', 'projectSnapshot.description', 'projectSnapshot.thumbnailUrl'];
const librarySessionFields = ['sessionId', 'learnerId', 'deploymentId', 'status', 'score', 'timeSpentSeconds', 'lastActivityAt', 'startedAt', 'evidence.furthestWatchedTime'];
const libraryInviteFields = ['deploymentId', 'recipientEmail', 'status', 'expiresAt', 'learnerUid', 'assignedByUid', 'assignedByName', 'createdAt'];

type LibraryVisibility = 'invite_only' | 'free_platform' | 'organization';

type StoredDeployment = {
  exampleLearnerUid?: string;
  id: string;
  ownerUid: string;
  creatorName?: string;
  projectId: string;
  orgId?: string;
  status: 'published' | 'archived';
  learnerVisibility?: LibraryVisibility;
  createdAt: number;
  manifest: { project: { title: string; versionLabel?: string }; media: { duration?: number }; certification?: { enabled?: boolean }; playback?: { sequentialViewing?: boolean }; interactions?: Array<{ id: string; rule: { required: boolean } }> };
  projectSnapshot: { description?: string; thumbnailUrl?: string; aiTutorEnabled?: boolean; publishing?: { learnerExperience?: { showAskAI?: boolean } } };
};

type LearnerSession = {
  assignmentId?: string;
  sessionId: string;
  learnerId: string;
  deploymentId: string;
  status?: string;
  score?: number;
  timeSpentSeconds?: number;
  lastActivityAt?: number;
  startedAt?: number;
  evidence?: { furthestWatchedTime?: number };
};

type LearnerInvite = {
  deploymentId: string;
  recipientEmail: string;
  status?: string;
  expiresAt?: number;
  learnerUid?: string;
};

function toLesson(deployment: StoredDeployment, session?: LearnerSession) {
  return {
    deploymentId: deployment.id,
    ...(deployment.exampleLearnerUid ? { exampleLesson: true } : {}),
    projectId: deployment.projectId,
    title: deployment.manifest.project.title,
    publisherName: String(deployment.creatorName || '').trim(),
    versionLabel: deployment.manifest.project.versionLabel || '1.0',
    description: String(deployment.projectSnapshot?.description || '').slice(0, 600),
    thumbnailUrl: String(deployment.projectSnapshot?.thumbnailUrl || ''),
    durationSeconds: Math.max(0, Number(deployment.manifest.media?.duration) || 0),
    assessmentEnabled: Boolean(deployment.manifest.certification?.enabled),
    noSkipEnabled: Boolean(deployment.manifest.playback?.sequentialViewing),
    aiHelpEnabled: deployment.projectSnapshot?.publishing?.learnerExperience?.showAskAI ?? Boolean(deployment.projectSnapshot?.aiTutorEnabled),
    visibility: deployment.learnerVisibility || 'invite_only',
    ...(session ? {
      sessionId: session.sessionId,
      status: session.status || 'In Progress',
      score: Math.max(0, Math.min(100, Number(session.score) || 0)),
      timeSpentSeconds: Math.max(0, Number(session.timeSpentSeconds) || 0),
      lastActivityAt: Number(session.lastActivityAt) || Number(session.startedAt) || 0,
      ...(Number.isFinite(session.evidence?.furthestWatchedTime) && Number(deployment.manifest.media?.duration) > 0 ? { watchPercent: Math.max(0, Math.min(100, Math.round(Number(session.evidence!.furthestWatchedTime) / Number(deployment.manifest.media.duration) * 100))) } : {}),
    } : {}),
  };
}

async function learnerContext(uid: string) {
  const profile = await adminFirestore.collection('users').doc(uid).get();
  const data = profile.data();
  const orgId = data?.accountScope === 'organization' && typeof data.orgId === 'string' ? data.orgId : undefined;
  if (!orgId) return {};
  const [membership, organization] = await Promise.all([
    adminFirestore.collection('organizations').doc(orgId).collection('memberAccess').doc(uid).get(),
    adminFirestore.collection('organizations').doc(orgId).get(),
  ]);
  return { orgId: membership.data()?.status === 'active' && membership.data()?.orgId === orgId &&
    organization.exists && !organization.data()?.archivedAt ? orgId : undefined };
}

function usableInvite(invite: LearnerInvite, uid: string) {
  return invite.status === 'sent' && Number(invite.expiresAt) > Date.now() || invite.status === 'redeemed' && invite.learnerUid === uid;
}

export async function libraryAccess(uid: string, email: string | undefined, deploymentId: string) {
  const [context, snap, directAssignment] = await Promise.all([
    learnerContext(uid),
    adminFirestore.collection(DEPLOYMENTS).doc(deploymentId).get(),
    hasDirectLessonAssignment(uid, deploymentId),
  ]);
  if (!snap.exists) return null;
  const deployment = { ...snap.data(), id: snap.id } as StoredDeployment;
  if (deployment.status !== 'published') return null;
  const allowed = { deployment, directAssignment };
  if (deployment.ownerUid === uid) return allowed;
  const visibility = deployment.learnerVisibility || 'invite_only';
  if (visibility === 'organization') return context.orgId && context.orgId === deployment.orgId ? allowed : null;
  if (directAssignment) return allowed;
  if (visibility === 'free_platform') return allowed;
  if (email) {
    const invite = await adminFirestore.collection(INVITES)
      .where('deploymentId', '==', deploymentId)
      .where('recipientEmail', '==', email.toLowerCase())
      .get();
    if (invite.docs.some(snapshot => usableInvite(snapshot.data() as LearnerInvite, uid))) return allowed;
  }
  return null;
}

export async function accessibleDeployment(uid: string, email: string | undefined, deploymentId: string) {
  return (await libraryAccess(uid, email, deploymentId))?.deployment || null;
}

export function registerLearnerLibraryRoutes(app: Express) {
  app.get('/api/learner/library', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'private, no-store');
    try {
      const { uid, email } = await requireAuthenticatedUser(req);
      const catalog = req.query?.view === 'catalog';
      const catalogExamples = await provisionExampleLessons(uid, { refreshLearnerExamples: catalog });
      const personalOnly = req.query?.view === 'personal';
      const context = learnerContext(uid);
      const [sessionSnapshot, freeSnapshot, organizationSnapshot, inviteSnapshot, assignmentSnapshot, membership] = await Promise.all([
        timeStage('library_sessions', () => adminFirestore.collection(SESSIONS).where('learnerId', '==', uid).select(...librarySessionFields).get()),
        personalOnly ? Promise.resolve({ docs: [] }) : timeStage('library_catalog', () => adminFirestore.collection(DEPLOYMENTS).where('status', '==', 'published').where('learnerVisibility', '==', 'free_platform').select(...libraryDeploymentFields).get()),
        context.then(value => !personalOnly && value.orgId
          ? timeStage('library_organization', () => adminFirestore.collection(DEPLOYMENTS).where('status', '==', 'published').where('learnerVisibility', '==', 'organization').where('orgId', '==', value.orgId!).select(...libraryDeploymentFields).get())
          : null),
        email
          ? timeStage('library_invitations', () => adminFirestore.collection(INVITES).where('recipientEmail', '==', email.toLowerCase()).select(...libraryInviteFields).get())
          : Promise.resolve(null),
        timeStage('library_assignments', () => adminFirestore.collection(LESSON_ASSIGNMENTS).where('learnerUid', '==', uid).select('deploymentId', 'status', 'assignedByUid', 'assignedByName', 'assignedAt').get()),
        context,
      ]);

      const sessions = sessionSnapshot.docs.map((doc) => doc.data() as LearnerSession);
      const sessionByDeployment = new Map<string, LearnerSession>();
      sessions.forEach((session) => {
        const current = sessionByDeployment.get(session.deploymentId);
        if (!current || (session.lastActivityAt || session.startedAt || 0) > (current.lastActivityAt || current.startedAt || 0)) sessionByDeployment.set(session.deploymentId, session);
      });
      // Share only reads in this request; access is checked again on the next request.
      const deploymentReads = new Map<string, Promise<FirebaseFirestore.DocumentSnapshot>>();
      const readDeployment = (id: string) => {
        let pending = deploymentReads.get(id);
        if (!pending) {
          pending = adminFirestore.getAll(adminFirestore.collection(DEPLOYMENTS).doc(id), { fieldMask: libraryDeploymentFields }).then(([snapshot]) => snapshot);
          deploymentReads.set(id, pending);
        }
        return pending;
      };
      for (const snapshot of [...freeSnapshot.docs, ...(organizationSnapshot?.docs || [])]) deploymentReads.set(snapshot.id, Promise.resolve(snapshot));
      const deploymentIds = [...new Set(sessions.map((session) => session.deploymentId).filter(Boolean))];
      const invitedDeploymentIds = (inviteSnapshot?.docs || [])
        .filter(snapshot => usableInvite(snapshot.data() as LearnerInvite, uid))
        .map(snapshot => (snapshot.data() as LearnerInvite).deploymentId);
      const invitedIds = new Set(invitedDeploymentIds);
      const acceptedIds = new Set((inviteSnapshot?.docs || [])
        .filter(snapshot => snapshot.data()?.status === 'redeemed' && snapshot.data()?.learnerUid === uid)
        .map(snapshot => snapshot.data()?.deploymentId));
      const invitationDetails = (id: string) => invitedIds.has(id) ? { invited: true, invitationPending: !acceptedIds.has(id) } : {};
      const activeAssignmentIds = [...new Set(assignmentSnapshot.docs.filter(record => record.data().status === 'active').map(record => String(record.data().deploymentId || '')).filter(Boolean))];
      // Read each referenced publication once, in bounded, field-masked batches.
      const missingIds = [...new Set([...deploymentIds, ...invitedDeploymentIds, ...activeAssignmentIds])].filter(id => !deploymentReads.has(id));
      const publications = timeStage('library_publications', async () => {
        for (let offset = 0; offset < missingIds.length; offset += 100) {
          const snapshots = await adminFirestore.getAll(...missingIds.slice(offset, offset + 100).map(id => adminFirestore.collection(DEPLOYMENTS).doc(id)), { fieldMask: libraryDeploymentFields });
          snapshots.forEach(snapshot => deploymentReads.set(snapshot.id, Promise.resolve(snapshot)));
        }
      });
      const validation = timeStage('library_assignment_access', () => Promise.all(activeAssignmentIds.map(async id => await hasDirectLessonAssignment(uid, id) ? id : null)));
      const [, validatedAssignments] = await Promise.all([publications, validation]);
      const [sessionDeployments, invitedDeployments] = await Promise.all([
        Promise.all(deploymentIds.map(readDeployment)),
        Promise.all([...new Set(invitedDeploymentIds)].map(readDeployment)),
      ]);
      const assignedIds = new Set(validatedAssignments.filter((id): id is string => id !== null));
      const assignedDeployments = await Promise.all([...assignedIds].map(readDeployment));
      const inOrganization = (deployment: StoredDeployment) =>
        deployment.learnerVisibility === 'organization' && Boolean(membership.orgId && deployment.orgId === membership.orgId);
      const withinScope = (deployment: StoredDeployment) =>
        deployment.learnerVisibility !== 'organization' || deployment.ownerUid === uid || inOrganization(deployment);
      const independentlyAvailable = (deployment: StoredDeployment) =>
        deployment.ownerUid === uid || deployment.learnerVisibility === 'free_platform' || inOrganization(deployment) || assignedIds.has(deployment.id);
      const enrolled = sessionDeployments
        .filter(snapshot => snapshot.exists)
        .map(snapshot => ({ ...snapshot.data(), id: snapshot.id }) as StoredDeployment)
        .filter(deployment => deployment.status === 'published' && withinScope(deployment) &&
          (independentlyAvailable(deployment) || invitedIds.has(deployment.id)))
        .map(deployment => ({
          ...toLesson(deployment, sessionByDeployment.get(deployment.id)),
          assigned: assignedIds.has(deployment.id),
          ...invitationDetails(deployment.id),
          ...(invitedIds.has(deployment.id) && independentlyAvailable(deployment) ? { invitationPending: false } : {}),
        }))
        .sort((a, b) => b.lastActivityAt - a.lastActivityAt);
      const discoverable = [...new Map([...freeSnapshot.docs, ...(organizationSnapshot?.docs || []), ...invitedDeployments, ...assignedDeployments].map(snapshot => [snapshot.id, snapshot])).values()]
        .filter(snapshot => snapshot.exists)
        .map((snapshot) => ({ ...snapshot.data(), id: snapshot.id }) as StoredDeployment)
        .filter((deployment) => deployment.status === 'published' && withinScope(deployment))
        .filter((deployment) => !sessionByDeployment.has(deployment.id))
        .map(deployment => ({
          ...toLesson(deployment), assigned: assignedIds.has(deployment.id), ...invitationDetails(deployment.id),
          ...(invitedIds.has(deployment.id) && independentlyAvailable(deployment) ? { invitationPending: false } : {}),
        }))
        .sort((a, b) => a.title.localeCompare(b.title));

      const sources = new Map<string, FirebaseFirestore.DocumentData>();
      for (const record of inviteSnapshot?.docs || []) {
        const data = record.data();
        if (usableInvite(data as LearnerInvite, uid) && Number(data.createdAt || 0) >= Number(sources.get(data.deploymentId)?.createdAt || 0)) sources.set(data.deploymentId, data);
      }
      for (const record of assignmentSnapshot.docs) {
        const data = record.data();
        if (data.status === 'active' && assignedIds.has(data.deploymentId)) sources.set(data.deploymentId, data);
      }
      const assignerNames = new Map<string, string>();
      const visibleLessons = [...enrolled, ...discoverable];
      const publisherOwners = new Map<string, string>();
      for (const item of [...sessionDeployments, ...invitedDeployments, ...assignedDeployments, ...freeSnapshot.docs, ...(organizationSnapshot?.docs || [])]) {
        if (item.exists !== false && item.data()?.ownerUid) publisherOwners.set(item.id, String(item.data()!.ownerUid));
      }
      const missingPublisher = (name: string) => !name || ['VLearn creator', 'Lesson creator', 'Unknown publisher'].includes(name);
      const publisherIds = visibleLessons.filter(lesson => missingPublisher(lesson.publisherName)).map(lesson => publisherOwners.get(lesson.deploymentId)).filter((id): id is string => Boolean(id));
      const assignerIds = [...new Set([...publisherIds, ...visibleLessons.map(lesson => sources.get(lesson.deploymentId)).filter(source => source && !source.assignedByName && source.assignedByUid).map(source => String(source!.assignedByUid))])];
      await timeStage('library_attribution', async () => {
        for (let offset = 0; offset < assignerIds.length; offset += 100) {
          const profiles = await adminFirestore.getAll(...assignerIds.slice(offset, offset + 100).map(id => adminFirestore.collection('users').doc(id)), { fieldMask: ['displayName', 'name'] });
          profiles.forEach(profile => assignerNames.set(profile.id, String(profile.data()?.displayName || profile.data()?.name || '')));
        }
      });
      const withSource = async (lesson: ReturnType<typeof toLesson> & { assigned?: boolean; invited?: boolean }) => {
        const publisherName = missingPublisher(lesson.publisherName) ? assignerNames.get(publisherOwners.get(lesson.deploymentId) || '') || '' : lesson.publisherName;
        lesson = { ...lesson, publisherName };
        const source = sources.get(lesson.deploymentId);
        if (!source || !lesson.assigned && !lesson.invited) return lesson;
        let assignedByName = String(source.assignedByName || '');
        const assignerUid = String(source.assignedByUid || '');
        if (!assignedByName && assignerUid) {
          assignedByName = assignerNames.get(assignerUid) || '';
        }
        return { ...lesson, assignedByName: assignedByName || 'Assignment source unavailable', assignedAt: Number(source.assignedAt || source.createdAt || 0) };
      };
      const [enrolledWithSource, discoverableWithSource] = await Promise.all([Promise.all(enrolled.map(withSource)), Promise.all(discoverable.map(withSource))]);
      const organizationIds = new Set(organizationSnapshot?.docs.map(doc => doc.id));
      const belongsInCatalog = (lesson: typeof enrolledWithSource[number]) =>
        lesson.visibility === 'free_platform' || (lesson.visibility === 'organization' && organizationIds.has(lesson.deploymentId)) ||
        lesson.invited || Boolean(lesson.exampleLesson && catalogExamples?.has(lesson.deploymentId));
      return res.json({
        enrolled: catalog ? enrolledWithSource.filter(belongsInCatalog) : enrolledWithSource,
        discoverable: catalog ? discoverableWithSource.filter(belongsInCatalog) : discoverableWithSource,
      });
    } catch (error) {
      if (isAuthTokenError(error)) return res.status(authErrorStatus(error)).json({ error: 'UNAUTHORIZED' });
      console.error('Read learner library failed:', error);
      return res.status(500).json({ error: 'LEARNER_LIBRARY_READ_FAILED', message: 'Unable to load your learning library.' });
    }
  });

  app.post('/api/learner/library/:deploymentId/start', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'private, no-store');
    try {
      const { uid, email } = await requireAuthenticatedUser(req);
      const id = String(req.params.deploymentId || '').trim();
      const [access, existing] = await Promise.all([
        timeStage('lesson_open_access', () => libraryAccess(uid, email, id)),
        timeStage('lesson_open_session', () => adminFirestore.collection(SESSIONS).where('learnerId', '==', uid).where('deploymentId', '==', id).select('sessionId', 'evidence', 'lastActivityAt', 'startedAt', 'assignmentId').get()),
      ]);
      if (!access) return res.status(403).json({ error: 'LESSON_NOT_AVAILABLE', message: 'This lesson is not available in your learning library.' });
      const { deployment, directAssignment } = access;
      const runtime = publicDeployment(deployment as unknown as PublishedDeployment);
      if (!existing.empty) {
        if (!deployment.exampleLearnerUid) await timeStage('lesson_open_entitlement', async () => countLearnerStart(await workspaceForCreator(deployment.ownerUid), uid, () => {}));
        const sessions = existing.docs.map(doc => doc.data() as LearnerSession).sort((a, b) => (b.lastActivityAt || b.startedAt || 0) - (a.lastActivityAt || a.startedAt || 0));
        if (directAssignment && sessions[0].assignmentId !== assignmentId(deployment.id, uid)) await adminFirestore.collection(SESSIONS).doc(sessions[0].sessionId).update({ assignmentId: assignmentId(deployment.id, uid) });
        return res.json({ sessionId: sessions[0].sessionId, deploymentId: deployment.id, deployment: { ...runtime, ...(sessions[0].evidence ? { learnerEvidence: sessions[0].evidence } : {}) } });
      }
      const now = Date.now();
      const sessionId = 'lib_' + createHash('sha256').update(JSON.stringify([uid, id])).digest('hex').slice(0, 32);
      const sessionRef = adminFirestore.collection(SESSIONS).doc(sessionId);
      const createSession = async (transaction: FirebaseFirestore.Transaction) => {
        if ((await transaction.get(sessionRef)).exists) return;
        transaction.create(sessionRef, {
        sessionId, deploymentId: deployment.id, projectId: deployment.projectId, creatorId: deployment.ownerUid,
        ...(directAssignment ? { assignmentId: assignmentId(deployment.id, uid) } : {}),
        learnerId: uid, learnerEmail: email || '', learnerName: '', authMethod: 'library',
        status: 'In Progress', score: 0, timeSpentSeconds: 0, answers: [],
        evidence: { currentTime: 0, furthestWatchedTime: 0, activePlaybackSeconds: 0, interactionAttempts: {} },
        startedAt: now, lastActivityAt: now, createdAt: now, updatedAt: now,
        });
      };
      await timeStage('lesson_open_entitlement', async () => deployment.exampleLearnerUid === uid
        ? adminFirestore.runTransaction(createSession)
        : countLearnerStart(await workspaceForCreator(deployment.ownerUid), uid, createSession));
      return res.status(201).json({ sessionId, deploymentId: deployment.id, deployment: runtime });
    } catch (error) {
      if (isAuthTokenError(error)) return res.status(authErrorStatus(error)).json({ error: 'UNAUTHORIZED' });
      if (entitlementError(error)) return res.status(409).json({ error: 'MONTHLY_LEARNER_LIMIT', message: 'This workspace has reached its monthly new learner limit. Existing learners can continue their lessons.' });
      console.error('Start learner library lesson failed:', error);
      return res.status(500).json({ error: 'LEARNER_LESSON_START_FAILED', message: 'Unable to start this lesson.' });
    }
  });
}
