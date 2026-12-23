import { projectedDocuments } from './projectedDocuments';
import { registerAssessmentReportingRoutes } from './assessmentReportingRoutes';
import { gradeAssessmentResponses, mapAssessmentQuestions } from './assessmentScoring';
import { assessmentResultEmail, sendEmail } from './emailTemplates';
import { hasDirectLessonAssignment } from './lessonAssignments';
import { assertLessonLease, lessonLease } from './lessonSessionLocks';
import { assertTenantActive } from './accountStatus';
import { createHash, randomUUID } from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { isAuthTokenError, authErrorStatus } from './auth';
import { authenticateServerUser, requireRole, type AuthenticatedRequest } from './rbacMiddleware';
import { adminAuth, adminFirestore } from './firebaseRuntime';
import type { AnyInteraction, CertificationQuestion } from '../../../domain/src/project/types';
import { evaluatePublishedVideoCompletion, type LearnerRuntimeEvidence, type PublishedVideoManifest } from '../../../domain/src/publishing';

const DEPLOYMENTS = 'publishedVideoDeployments';
const ATTEMPTS = 'certificationAssessmentAttempts';
const CERTIFICATES = 'issuedCertificates';
const ATTEMPT_LOCKS = 'certificationAssessmentAttemptLocks';

function attemptLockId(deploymentId: string, learnerId: string) {
  return createHash('sha256').update(`${deploymentId}:${learnerId}`).digest('hex');
}

function routeError(code: string, status: number, details?: Record<string, unknown>) {
  const error = new Error(code) as Error & { status?: number; details?: Record<string, unknown> };
  error.status = status;
  error.details = details;
  return error;
}

/** Learning authority comes from enrollment, independently of workspace role. */
async function assessmentEnrollments(uid: string, deploymentId: string, deployment: { status?: string; orgId?: string }) {
  if (deployment.status !== 'published') throw routeError('LESSON_NOT_AVAILABLE', 403);
  if (deployment.orgId) await assertTenantActive(deployment.orgId);
  const sessions = await adminFirestore.collection('publishedVideoLearnerSessions')
    .where('deploymentId', '==', deploymentId).where('learnerId', '==', uid).get();
  const enrolled: FirebaseFirestore.DocumentSnapshot[] = [];
  for (const session of sessions.docs) {
    const data = session.data();
    if (data.assignmentId || data.inviteId) {
      if (await hasDirectLessonAssignment(uid, deploymentId)) { enrolled.push(session); continue; }
      if (!data.inviteId) continue;
      const invite = (await adminFirestore.collection('publishedVideoInvites').doc(data.inviteId).get()).data();
      if (invite?.status !== 'redeemed' || invite.learnerUid !== uid || invite.deploymentId !== deploymentId) continue;
    }
    enrolled.push(session);
  }
  if (!enrolled.length) throw routeError('LESSON_NOT_AVAILABLE', 403);
  return enrolled;
}

function publicQuestion(interaction: AnyInteraction | CertificationQuestion) {
  const meta = 'bloomLevel' in interaction ? { bloomLevel: interaction.bloomLevel || 'understand', objectiveId: interaction.objectiveId || '', difficulty: interaction.difficulty || 'intermediate', points: Math.max(1, Number(interaction.points || 1)) } : { bloomLevel: 'understand', objectiveId: '', difficulty: 'intermediate', points: 1 };
  if (['scenario', 'multi-select', 'short-answer', 'case-analysis', 'ordering', 'matching'].includes(interaction.type)) {
    const question = interaction as import('../../../domain/src/project/types').AdvancedAssessmentQuestion;
    return { id: question.id, type: question.type, question: question.question, ...(question.scenario ? { scenario: question.scenario } : {}), ...(question.options ? { options: question.options.map(({ id, text }) => ({ id, text })) } : {}), ...(question.items ? { items: shuffled(question.items) } : {}), ...(question.pairs ? { pairs: question.pairs.map(pair => ({ id: pair.id, left: pair.left })), matchingOptions: shuffled(question.pairs.map(pair => ({ id: pair.rightId, text: pair.right }))) } : {}), ...meta };
  }
  if (interaction.type === 'multiple-choice') return { id: interaction.id, type: interaction.type, question: interaction.question, options: interaction.options.map(({ id, text }) => ({ id, text })), ...meta };
  if (interaction.type === 'true-false') return { id: interaction.id, type: interaction.type, question: interaction.question || ('statement' in interaction ? interaction.statement || '' : ''), options: [{ id: 'true', text: 'True' }, { id: 'false', text: 'False' }], ...meta };
  if (interaction.type === 'fill-blank') return { id: interaction.id, type: interaction.type, question: interaction.question || ('prompt' in interaction ? interaction.prompt || '' : ''), ...('templateText' in interaction && interaction.templateText !== undefined ? { templateText: interaction.templateText } : {}), ...meta };
  return { id: interaction.id, type: interaction.type, question: 'Question' };
}

function assessmentEligibility(manifest: PublishedVideoManifest, sessions: FirebaseFirestore.DocumentSnapshot[]) {
  const best = sessions.map(session => session.data()?.evidence as LearnerRuntimeEvidence | undefined).filter(Boolean)
    .sort((a, b) => (b!.furthestWatchedTime || b!.currentTime || 0) - (a!.furthestWatchedTime || a!.currentTime || 0))[0];
  const evaluation = best ? evaluatePublishedVideoCompletion(manifest, best) : null;
  const watchedSeconds = Math.max(0, Number(best?.furthestWatchedTime || best?.currentTime || 0));
  const requiredSeconds = Math.max(0, manifest.media.duration);
  const watchComplete = Boolean(evaluation?.watch.satisfied) && watchedSeconds >= manifest.media.duration - .5;
  const checkpointsComplete = Boolean(evaluation?.interactions.satisfied);
  return {
    eligible: Boolean(evaluation?.requirementsSatisfied) && watchComplete,
    requirements: {
      watchTime: { complete: watchComplete, watchedSeconds, requiredSeconds, percent: evaluation?.watch.percent || 0, requiredPercent: manifest.completion.requiredWatchPercent },
      score: { complete: Boolean(evaluation?.score.satisfied) || !manifest.completion.requirePassingScore, required: manifest.completion.requirePassingScore, percent: evaluation?.score.percent || 0, requiredPercent: manifest.completion.passingScorePercent },
      checkpoints: { complete: checkpointsComplete, completed: evaluation?.interactions.requiredCompleted || 0, required: evaluation?.interactions.requiredTotal || 0, missingIds: evaluation?.interactions.missingRequiredInteractionIds || [] },
    },
  };
}

function resumeAssessment(data: any, attempt: any, id: string) {
  const questions = new Map<string, AnyInteraction | CertificationQuestion>([
    ...(data.manifest.interactions || []).map((item: any) => [item.id, item.payload] as [string, AnyInteraction]),
    ...(data.manifest.certification?.questions || []).map((item: CertificationQuestion) => [item.id, item] as [string, CertificationQuestion]),
  ]);
  return { attemptId: id, expiresAt: attempt.expiresAt, draftResponses: attempt.draftResponses || {}, draftRevision: attempt.draftRevision || 0, focusLossCount: attempt.focusLossCount || 0, questions: attempt.questions || attempt.questionIds.map((questionId: string) => questions.get(questionId)).filter(Boolean).map(publicQuestion) };
}

function correct(interaction: AnyInteraction | CertificationQuestion, response: unknown) {
  if (interaction.type === 'multiple-choice') {
    const answerIds = Array.isArray(response) ? response.map(String) : [String(response)];
    const correctIds = interaction.options.filter((option) => option.isCorrect).map((option) => option.id);
    return answerIds.length === correctIds.length && answerIds.every((id) => correctIds.includes(id));
  }
  if (interaction.type === 'true-false') return String(response) === String(interaction.isTrue);
  if (interaction.type === 'fill-blank') {
    const values = interaction.correctAnswers || ('correctAnswer' in interaction && interaction.correctAnswer ? [interaction.correctAnswer] : []);
    return values.some((value) => value.trim().toLowerCase() === String(response || '').trim().toLowerCase());
  }
  return false;
}

function expectedAnswer(interaction: AnyInteraction | CertificationQuestion): unknown {
  if (interaction.type === 'multiple-choice') return interaction.options.filter((option) => option.isCorrect).map((option) => option.id);
  if (interaction.type === 'true-false') return interaction.isTrue;
  if (interaction.type === 'fill-blank') return interaction.correctAnswers || ('correctAnswer' in interaction ? [interaction.correctAnswer].filter(Boolean) : []);
  return null;
}

function shuffled<T>(items: T[]): T[] {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
  }
  return copy;
}

function withCertificationAnswerKey(question: CertificationQuestion, key?: { correctOptionIds?: string[]; isTrue?: boolean; correctAnswers?: string[]; correctOrder?: string[]; pairs?: import("../../../domain/src/project/types").AdvancedAssessmentQuestion["pairs"]; rubric?: import("../../../domain/src/project/types").AssessmentRubricCriterion[]; modelAnswer?: string }): CertificationQuestion {
  if (!key) return question;
  if (question.type === 'multiple-choice') return { ...question, options: question.options.map((option) => ({ ...option, isCorrect: key.correctOptionIds?.includes(option.id) || false })) };
  if (question.type === 'true-false') return { ...question, isTrue: Boolean(key.isTrue) };
  if (question.type === 'fill-blank') return { ...question, correctAnswers: key.correctAnswers || [] };
  if ('options' in question && question.options) return { ...question, options: question.options.map(option => ({ ...option, isCorrect: key.correctOptionIds?.includes(option.id) || false })) };
  return { ...question, ...key };
}

function withInteractionAnswerKey(interaction: AnyInteraction, key?: { correctOptionIds?: string[]; isTrue?: boolean; correctAnswers?: string[]; correctOrder?: string[]; pairs?: import("../../../domain/src/project/types").AdvancedAssessmentQuestion["pairs"]; rubric?: import("../../../domain/src/project/types").AssessmentRubricCriterion[]; modelAnswer?: string }): AnyInteraction {
  if (!key) return interaction;
  if (interaction.type === 'multiple-choice') return { ...interaction, options: interaction.options.map((option) => ({ ...option, isCorrect: key.correctOptionIds?.includes(option.id) || false })) };
  if (interaction.type === 'true-false') return { ...interaction, isTrue: Boolean(key.isTrue) };
  if (interaction.type === 'fill-blank') return { ...interaction, correctAnswers: key.correctAnswers || [] };
  return interaction;
}

export function registerAssessmentRoutes(app: Express) {
  registerAssessmentReportingRoutes(app);
  app.get('/api/admin/assessment-attempts', authenticateServerUser, requireRole('platform_admin', 'organization_admin', 'organization_creator', 'individual_creator'), async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const actor = req.user;
      if (!actor || !['platform_admin', 'organization_admin', 'organization_creator', 'individual_creator'].includes(actor.role)) return res.status(403).json({ error: 'FORBIDDEN' });
      const organizationScoped = actor.role === 'organization_admin' || actor.role === 'organization_creator';
      if (organizationScoped) {
        if (!actor.orgId) return res.status(403).json({ error: 'ORGANIZATION_ACCESS_REQUIRED' });
        await assertTenantActive(actor.orgId);
      }
      const deploymentCache = new Map<string, FirebaseFirestore.DocumentSnapshot>();
      const canReview = (deployment: { ownerUid?: string; orgId?: string } | undefined) => {
        if (actor.role === 'platform_admin') return true;
        if (!deployment) return false;
        if (organizationScoped && deployment.orgId !== actor.orgId) return false;
        if (actor.role === 'organization_admin') return true;
        return deployment.ownerUid === actor.uid && (organizationScoped || !deployment.orgId);
      };
      let documents: FirebaseFirestore.QueryDocumentSnapshot[];
      if (actor.role === 'platform_admin') {
        documents = (await adminFirestore.collection(ATTEMPTS).limit(500).get()).docs;
      } else {
        // Scope lessons before reading attempts, including legacy records without creator/org fields.
        const lessons = await adminFirestore.collection(DEPLOYMENTS)
          .where(organizationScoped ? 'orgId' : 'ownerUid', '==', organizationScoped ? actor.orgId : actor.uid).get();
        const allowed = lessons.docs.filter(document => canReview(document.data()));
        allowed.forEach(document => deploymentCache.set(document.id, document));
        documents = (await Promise.all(allowed.map(document => adminFirestore.collection(ATTEMPTS)
          .where('deploymentId', '==', document.id).limit(500).get()))).flatMap(snapshot => snapshot.docs);
      }
      const missingDeploymentIds = documents.map(document => String(document.data().deploymentId || '')).filter(id => !deploymentCache.has(id));
      for (const document of await projectedDocuments(DEPLOYMENTS, missingDeploymentIds, ['ownerUid', 'orgId', 'manifest.project'])) deploymentCache.set(document.id, document);
      const certificateIds = documents.filter(document => canReview(deploymentCache.get(String(document.data().deploymentId || ''))?.data())).map(document => {
        const attempt = document.data();
        return String(attempt.certificateId !== undefined ? attempt.certificateId || '' : attempt.passed ? `cert_${document.id}` : '');
      });
      const certificateCache = new Map((await projectedDocuments(CERTIFICATES, certificateIds)).map(document => [document.id, document]));
      const learners = new Map<string, ReturnType<typeof adminAuth.getUser>>();
      const records = await Promise.all(documents.map(async (document) => {
        const attempt = document.data() as Record<string, any>;
        const deploymentId = String(attempt.deploymentId || '');
        const deployment = deploymentCache.get(deploymentId);
        const deploymentData = deployment?.data() as { ownerUid?: string; orgId?: string; manifest?: PublishedVideoManifest } | undefined;
        if (!canReview(deploymentData)) return null;
        const orgId = String(deploymentData?.orgId || attempt.orgId || '');
        const certificateId = attempt.certificateId !== undefined ? attempt.certificateId : attempt.passed ? `cert_${document.id}` : null;
        const certificate = certificateId ? certificateCache.get(String(certificateId)) : null;
        let learnerName = String(attempt.learnerName || 'Verified learner');
        let learnerEmail = String(attempt.learnerEmail || '');
        if (!attempt.learnerName || !attempt.learnerEmail) {
          try {
            const uid = String(attempt.learnerId || '');
            if (!learners.has(uid)) learners.set(uid, adminAuth.getUser(uid));
            const learner = await learners.get(uid)!;
            learnerName = learner.displayName || learner.email?.split('@')[0] || learnerName;
            learnerEmail = learner.email || learnerEmail;
          } catch { /* A deleted learner must not hide an assessment record. */ }
        }
        return {
          attemptId: document.id,
          deploymentId,
          orgId: orgId || null,
          learnerId: attempt.learnerId,
          learnerName,
          learnerEmail,
          lessonTitle: deploymentData?.manifest?.project?.title || 'Published lesson',
          versionLabel: deploymentData?.manifest?.project?.versionLabel || '',
          startedAt: Number(attempt.startedAt || 0),
          submittedAt: Number(attempt.submittedAt || 0),
          expiresAt: Number(attempt.expiresAt || 0),
          durationSeconds: attempt.submittedAt ? Math.max(0, Math.round((Number(attempt.submittedAt) - Number(attempt.startedAt || attempt.submittedAt)) / 1000)) : null,
          score: Number(attempt.score || 0),
          passed: Boolean(attempt.passed),
          expired: Boolean(attempt.expired),
          passingScorePercent: Number(attempt.policy?.passingScorePercent || 0),
          responses: attempt.responses || {},
          questionResults: Array.isArray(attempt.questionResults) ? attempt.questionResults : [],
          certificate: certificate?.exists ? { certificateId: certificate.id, ...certificate.data() } : null,
        };
      }));
      return res.json({ attempts: records.filter(Boolean).sort((a, b) => Number(b!.submittedAt || b!.startedAt) - Number(a!.submittedAt || a!.startedAt)) });
    } catch (error) {
      const scopedError = error as Error & { status?: number };
      if (scopedError.status) return res.status(scopedError.status).json({ error: scopedError.message });
      console.error('Read assessment records failed:', error);
      return res.status(500).json({ error: 'ASSESSMENT_RECORDS_READ_FAILED' });
    }
  });

  app.get('/api/certificates/:certificateId', async (req: Request, res: Response) => {
    try {
      const certificate = await adminFirestore.collection(CERTIFICATES).doc(req.params.certificateId).get();
      if (!certificate.exists) return res.status(404).json({ valid: false, error: 'CERTIFICATE_NOT_FOUND' });
      const data = certificate.data() as { deploymentId: string; issuedAt: number; score: number; verificationCode: string; learnerName?: string };
      const deployment = await adminFirestore.collection(DEPLOYMENTS).doc(data.deploymentId).get();
      const manifest = deployment.data()?.manifest as PublishedVideoManifest | undefined;
      return res.json({ valid: true, certificateId: certificate.id, verificationCode: data.verificationCode, issuedAt: data.issuedAt, score: data.score, learnerName: data.learnerName || 'Verified learner', lessonTitle: manifest?.project?.title || 'VLearn lesson', versionLabel: manifest?.project?.versionLabel || '', issuerName: 'VLearn Studio' });
    } catch { return res.status(500).json({ valid: false, error: 'CERTIFICATE_VERIFY_FAILED' }); }
  });

  /** Learner-owned certificate library. Public verification remains separate. */
  app.get('/api/learner/certificates', authenticateServerUser, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const certificates = await adminFirestore.collection(CERTIFICATES)
        .where('learnerId', '==', req.user!.uid)
        .limit(100)
        .get();
      const deployments = new Map((await projectedDocuments(DEPLOYMENTS, certificates.docs.map(document => String(document.data().deploymentId || '')), ['manifest.project'])).map(document => [document.id, document]));
      const records = certificates.docs.map((certificate) => {
        const data = certificate.data() as { deploymentId: string; issuedAt: number; score: number; verificationCode: string; learnerName?: string };
        const manifest = deployments.get(data.deploymentId)?.data()?.manifest as PublishedVideoManifest | undefined;
        return {
          certificateId: certificate.id,
          verificationCode: data.verificationCode,
          issuedAt: data.issuedAt,
          score: data.score,
          learnerName: data.learnerName || req.user?.displayName || 'Verified learner',
          lessonTitle: manifest?.project?.title || 'VLearn lesson',
          versionLabel: manifest?.project?.versionLabel || '',
          issuerName: 'VLearn Studio',
        };
      });
      records.sort((a, b) => b.issuedAt - a.issuedAt);
      return res.json({ certificates: records });
    } catch (error) {
      const route = error as Error & { status?: number };
      return res.status(isAuthTokenError(error) ? authErrorStatus(error) : route.status || 500).json({ error: route.status ? route.message : 'CERTIFICATE_LIBRARY_FAILED' });
    }
  });

  app.get('/api/certification/:deploymentId/status', authenticateServerUser, async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const deployment = await adminFirestore.collection(DEPLOYMENTS).doc(req.params.deploymentId).get();
      const policy = deployment.data()?.manifest?.certification;
      if (!deployment.exists || !policy?.enabled) return res.status(404).json({ error: 'CERTIFICATION_NOT_ENABLED' });
      const data = deployment.data() as { status?: string; orgId?: string; manifest: PublishedVideoManifest };
      const sessions = await assessmentEnrollments(req.user!.uid, req.params.deploymentId, data);
      const eligibility = assessmentEligibility(data.manifest, sessions);
      const attempts = await adminFirestore.collection(ATTEMPTS)
        .where('deploymentId', '==', req.params.deploymentId).where('learnerId', '==', req.user!.uid).get();
      const submitted = attempts.docs.filter(doc => doc.data().submittedAt)
        .sort((a, b) => Number(b.data().submittedAt) - Number(a.data().submittedAt));
      const latest = submitted[0];
      const active = attempts.docs.filter(doc => !doc.data().submittedAt)
        .sort((a, b) => Number(a.data().startedAt) - Number(b.data().startedAt))[0];
      const lastSubmittedAt = latest ? Number(latest.data().submittedAt) : 0;
      return res.json({
        eligibility,
        result: latest ? { score: Number(latest.data().score || 0), passed: Boolean(latest.data().passed), certificateId: latest.data().certificateId !== undefined ? latest.data().certificateId : latest.data().passed ? `cert_${latest.id}` : null, pointsEarned: Number(latest.data().pointsEarned || 0), pointsPossible: Number(latest.data().pointsPossible || 0), bloomBreakdown: latest.data().bloomBreakdown || {} } : null,
        canRetake: attempts.size < Math.max(1, Number(policy.maxAttempts || 1)),
        availableAt: lastSubmittedAt ? lastSubmittedAt + Number(policy.cooldownSeconds || 0) * 1000 : 0,
        attempt: active ? resumeAssessment(deployment.data(), active.data(), active.id) : null,
      });
    } catch { return res.status(500).json({ error: 'ASSESSMENT_STATUS_FAILED' }); }
  });

  app.post('/api/certification/:deploymentId/start', authenticateServerUser, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const learnerId = req.user!.uid;
      const name = confirmedFullName((await adminFirestore.collection('users').doc(learnerId).get()).data());
      if (!name) return res.status(400).json({ error: 'FULL_NAME_REQUIRED', message: 'Confirm your full name in your profile before starting the assessment.' });
      const deployment = await adminFirestore.collection(DEPLOYMENTS).doc(req.params.deploymentId).get();
      if (!deployment.exists) return res.status(404).json({ error: 'DEPLOYMENT_NOT_FOUND' });
      const data = deployment.data() as { status?: string; manifest: PublishedVideoManifest; ownerUid: string; orgId?: string; certificationAnswerKey?: Record<string, { correctOptionIds?: string[]; isTrue?: boolean; correctAnswers?: string[]; correctOrder?: string[]; pairs?: import("../../../domain/src/project/types").AdvancedAssessmentQuestion["pairs"]; rubric?: import("../../../domain/src/project/types").AssessmentRubricCriterion[]; modelAnswer?: string }> };
      const policy = data.manifest.certification;
      if (!policy?.enabled) return res.status(400).json({ error: 'CERTIFICATION_NOT_ENABLED' });
      const sessions = await assessmentEnrollments(learnerId, String(req.params.deploymentId), data);
      if (!assessmentEligibility(data.manifest, sessions).eligible) {
        return res.status(403).json({ error: 'LESSON_REQUIREMENTS_NOT_MET' });
      }
      const byId = new Map(data.manifest.interactions.map((item) => [item.id, item.payload]));
      const questions: Array<AnyInteraction | CertificationQuestion> = policy.questions?.length
        ? policy.questions.map(question => withCertificationAnswerKey(question as CertificationQuestion, data.certificationAnswerKey?.[question.id]))
        : policy.questionIds.map((id) => {
          const interaction = byId.get(id) as AnyInteraction | undefined;
          return interaction ? withInteractionAnswerKey(interaction, data.certificationAnswerKey?.[id]) : undefined;
        }).filter(Boolean) as AnyInteraction[];
      const orderedQuestions = policy.randomizeQuestions ? shuffled(questions) : questions;
      const publicQuestions = orderedQuestions.map((question) => {
        const publicItem = publicQuestion(question as unknown as AnyInteraction | CertificationQuestion) as any;
        if (policy.randomizeOptions && Array.isArray(publicItem.options)) publicItem.options = shuffled(publicItem.options);
        return publicItem;
      });
      const now = Date.now(); const id = `assess_${randomUUID().replaceAll('-', '')}`;
      const attemptRef = adminFirestore.collection(ATTEMPTS).doc(id);
      const lockRef = adminFirestore.collection(ATTEMPT_LOCKS).doc(attemptLockId(req.params.deploymentId, learnerId));
      const started = await adminFirestore.runTransaction(async (transaction) => {
        await assertLessonLease(transaction, learnerId, String(req.params.deploymentId), lessonLease(req));
        const lock = await transaction.get(lockRef);
        const previous = await transaction.get(adminFirestore.collection(ATTEMPTS)
          .where('deploymentId', '==', req.params.deploymentId)
          .where('learnerId', '==', learnerId));
        const active = previous.docs.filter(doc => !doc.data().submittedAt && Number(doc.data().expiresAt) > now)
          .sort((a, b) => Number(a.data().startedAt) - Number(b.data().startedAt))[0];
        if (active) return resumeAssessment(data, active.data(), active.id);
        const lockData = lock.data() || {};
        const attemptCount = Math.max(Number(lockData.attemptCount || 0), previous.size);
        if (attemptCount >= policy.maxAttempts) throw routeError('ATTEMPT_LIMIT_REACHED', 403);
        const previousSubmission = previous.docs.reduce((latest, document) => Math.max(latest, Number(document.data().submittedAt || 0)), 0);
        const mostRecentSubmission = Math.max(Number(lockData.lastSubmittedAt || 0), previousSubmission);
        if (policy.cooldownSeconds > 0 && mostRecentSubmission && now < mostRecentSubmission + policy.cooldownSeconds * 1000) {
          throw routeError('ASSESSMENT_COOLDOWN_ACTIVE', 429, { availableAt: mostRecentSubmission + policy.cooldownSeconds * 1000 });
        }
        transaction.create(attemptRef, {
          id,
          deploymentId: req.params.deploymentId,
          learnerId,
          creatorId: data.ownerUid,
          certificateName: name,
          orgId: data.orgId || null,
          startedAt: now,
          expiresAt: now + policy.timeLimitSeconds * 1000,
          questionIds: orderedQuestions.map((q) => q.id),
          questions: publicQuestions,
          policy,
        });
        transaction.set(lockRef, {
          deploymentId: req.params.deploymentId,
          learnerId,
          attemptCount: attemptCount + 1,
          lastSubmittedAt: mostRecentSubmission || 0,
          updatedAt: now,
        }, { merge: true });
        return { attemptId: id, expiresAt: now + policy.timeLimitSeconds * 1000, questions: publicQuestions };
      });
      return res.status(201).json(started);
    } catch (error) {
      const route = error as Error & { status?: number; details?: Record<string, unknown> };
      return res.status(isAuthTokenError(error) ? authErrorStatus(error) : route.status || 500).json({ error: route.status ? route.message : 'ASSESSMENT_START_FAILED', ...(route.details || {}) });
    }
  });
  app.put('/api/certification/attempts/:attemptId/draft', authenticateServerUser, async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const learnerId = req.user!.uid;
      const ref = adminFirestore.collection(ATTEMPTS).doc(req.params.attemptId);
      const attempt = (await ref.get()).data();
      if (!attempt || attempt.learnerId !== learnerId) return res.status(404).json({ error: 'ATTEMPT_NOT_FOUND' });
      const deployment = (await adminFirestore.collection(DEPLOYMENTS).doc(attempt.deploymentId).get()).data();
      if (!deployment) return res.status(404).json({ error: 'DEPLOYMENT_NOT_FOUND' });
      await assessmentEnrollments(learnerId, attempt.deploymentId, deployment);
      const revision = Number(req.body?.revision);
      if (!Number.isSafeInteger(revision) || revision < 1) return res.status(400).json({ error: 'INVALID_DRAFT' });
      const input = req.body?.responses;
      if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length > 100) return res.status(400).json({ error: 'INVALID_DRAFT' });
      const allowed = new Set(attempt.questionIds as string[]);
      const responses: Record<string, unknown> = {};
      for (const [id, value] of Object.entries(input)) {
        if (!allowed.has(id)) return res.status(400).json({ error: 'INVALID_DRAFT' });
        if (typeof value === 'string' && value.length <= 3000) responses[id] = value;
        else if (Array.isArray(value) && value.length <= 8 && value.every(item => typeof item === 'string' && item.length <= 150)) responses[id] = value;
        else if (value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length <= 8 && Object.entries(value).every(([key, item]) => key.length <= 150 && typeof item === 'string' && item.length <= 150)) responses[id] = value;
        else return res.status(400).json({ error: 'INVALID_DRAFT' });
      }
      const savedRevision = await adminFirestore.runTransaction(async tx => {
        await assertLessonLease(tx, learnerId, attempt.deploymentId, lessonLease(req));
        const current = (await tx.get(ref)).data();
        if (!current || current.learnerId !== learnerId || current.submittedAt) throw routeError('ATTEMPT_UNAVAILABLE', 409);
        if (Date.now() >= Number(current.expiresAt)) throw routeError('ASSESSMENT_TIME_EXPIRED', 409);
        if (revision <= Number(current.draftRevision || 0)) return Number(current.draftRevision);
        tx.update(ref, { draftResponses: responses, draftRevision: revision, draftSavedAt: Date.now(), focusLossCount: Math.max(Number(current.focusLossCount || 0), Math.min(1000, Math.max(0, Math.trunc(Number(req.body?.focusLossCount) || 0)))) });
        return revision;
      });
      return res.json({ saved: true, revision: savedRevision });
    } catch (error) {
      const route = error as Error & { status?: number };
      return res.status(isAuthTokenError(error) ? authErrorStatus(error) : route.status || 500).json({ error: route.status ? route.message : 'ASSESSMENT_DRAFT_SAVE_FAILED' });
    }
  });
  app.post('/api/certification/attempts/:attemptId/submit', authenticateServerUser, async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const receivedAt = Date.now();
      const learnerId = req.user!.uid;
      const ref = adminFirestore.collection(ATTEMPTS).doc(req.params.attemptId);
      const snap = await ref.get();
      if (!snap.exists) return res.status(404).json({ error: 'ATTEMPT_NOT_FOUND' });
      const attempt = snap.data() as any;
      if (attempt.submittedAt) return res.status(409).json({ error: 'ASSESSMENT_ALREADY_SUBMITTED' });
      if (attempt.learnerId !== learnerId) return res.status(403).json({ error: 'ATTEMPT_UNAVAILABLE' });

      const deployment = await adminFirestore.collection(DEPLOYMENTS).doc(attempt.deploymentId).get();
      if (!deployment.exists) return res.status(404).json({ error: 'DEPLOYMENT_NOT_FOUND' });
      const deploymentData = deployment.data() as { status?: string; orgId?: string; manifest: PublishedVideoManifest; certificationAnswerKey?: Record<string, { correctOptionIds?: string[]; isTrue?: boolean; correctAnswers?: string[]; correctOrder?: string[]; pairs?: import("../../../domain/src/project/types").AdvancedAssessmentQuestion["pairs"]; rubric?: import("../../../domain/src/project/types").AssessmentRubricCriterion[]; modelAnswer?: string }> };
      await assessmentEnrollments(learnerId, attempt.deploymentId, deploymentData);
      const manifest = deploymentData.manifest;
      const timedOut = receivedAt >= Number(attempt.expiresAt || 0);
      const responses = timedOut ? attempt.draftResponses || {} : req.body?.responses && typeof req.body.responses === 'object' ? req.body.responses : {};
      const byId = new Map(manifest.interactions.map((item) => [item.id, withInteractionAnswerKey(item.payload, deploymentData.certificationAnswerKey?.[item.id])]));
      const assessmentById = new Map((manifest.certification?.questions || []).map((question) => [question.id, withCertificationAnswerKey(question as CertificationQuestion, deploymentData.certificationAnswerKey?.[question.id])]));
      const gradedResponses = await gradeAssessmentResponses(attempt.questionIds.map((id: string) => assessmentById.get(id) || byId.get(id)).filter(Boolean), responses, req.user!.uid);
      const questionResults = await mapAssessmentQuestions(attempt.questionIds as string[], async (id: string) => {
        const question = (assessmentById.get(id) || byId.get(id)) as AnyInteraction | CertificationQuestion;
        const publicItem = publicQuestion(question) as any;
        const graded = gradedResponses[id] || { fraction: 0 };
        return { questionId: id, type: question.type, question: publicItem.question, response: responses[id] ?? null, expectedAnswer: expectedAnswer(question), correct: graded.fraction === 1, earnedPoints: Math.round(graded.fraction * publicItem.points * 100) / 100, ...(graded.feedback ? { feedback: graded.feedback } : {}), bloomLevel: publicItem.bloomLevel, objectiveId: publicItem.objectiveId, difficulty: publicItem.difficulty, points: publicItem.points };
      });
      const pointsPossible = questionResults.reduce((total: number, item: any) => total + item.points, 0);
      const pointsEarned = questionResults.reduce((total: number, item: any) => total + item.earnedPoints, 0);
      const score = pointsPossible ? Math.round(pointsEarned / pointsPossible * 100) : 0;
      const bloomBreakdown = questionResults.reduce((groups: Record<string, { earned: number; possible: number; percent: number }>, item: any) => { const group = groups[item.bloomLevel] || { earned: 0, possible: 0, percent: 0 }; group.possible += item.points; group.earned += item.earnedPoints; group.percent = Math.round(group.earned / group.possible * 100); groups[item.bloomLevel] = group; return groups; }, {});
      const passed = score >= attempt.policy.passingScorePercent;
      // A deterministic certificate ID makes issuance idempotent even if the
      // request is retried after a network timeout.
      const certificateId = passed && attempt.policy.issueCertificate !== false ? `cert_${attempt.id}` : null;
      const learner = await adminAuth.getUser(learnerId);
      const learnerName = validAccountName(attempt.certificateName) ? attempt.certificateName : confirmedFullName((await adminFirestore.collection('users').doc(learnerId).get()).data());
      if (!learnerName) return res.status(400).json({ error: 'FULL_NAME_REQUIRED', message: 'Confirm your full name in your profile before submitting this assessment.' });
      const learnerEmail = learner.email || '';
      const lockRef = adminFirestore.collection(ATTEMPT_LOCKS).doc(attemptLockId(attempt.deploymentId, learnerId));
      const result = await adminFirestore.runTransaction(async (transaction) => {
        await assertLessonLease(transaction, learnerId, attempt.deploymentId, lessonLease(req));
        const currentRef = await transaction.get(ref);
        if (!currentRef.exists) throw routeError('ATTEMPT_NOT_FOUND', 404);
        const current = currentRef.data() as any;
        if (current.learnerId !== learnerId || current.submittedAt) throw routeError('ATTEMPT_UNAVAILABLE', 403);
        const submissionTime = receivedAt;
        transaction.update(ref, { submittedAt: submissionTime, timedOut, score, passed, certificateId, pointsEarned, pointsPossible, bloomBreakdown, responses, learnerName, learnerEmail, orgId: current.orgId || null, questionResults });
        if (certificateId) {
          transaction.create(adminFirestore.collection(CERTIFICATES).doc(certificateId), {
            id: certificateId,
            deploymentId: current.deploymentId,
            learnerId,
            learnerName,
            creatorId: current.creatorId,
            orgId: current.orgId || null,
            attemptId: current.id,
            issuedAt: submissionTime,
            score,
            verificationCode: certificateId.slice(-12).toUpperCase(),
          });
        }
        transaction.set(lockRef, { lastSubmittedAt: submissionTime, updatedAt: submissionTime }, { merge: true });
        return { expired: false as const, score, passed, certificateId, pointsEarned, pointsPossible, bloomBreakdown };
      });
      try {
        if (learnerEmail) {
          const creator = attempt.creatorId ? await adminAuth.getUser(attempt.creatorId) : null;
          await sendEmail({ ...assessmentResultEmail({ lessonTitle: manifest.project.title, learnerName: learnerName || 'Learner', score: result.score, passed: result.passed, pointsEarned: 'pointsEarned' in result ? result.pointsEarned : 0, pointsPossible: 'pointsPossible' in result ? result.pointsPossible : 0 }), to: learnerEmail, cc: creator?.email, idempotencyKey: `assessment-result-${ref.id}` });
          await ref.update({ resultEmailStatus: 'sent', resultEmailSentAt: Date.now() });
        }
      } catch (error) {
        console.error('Assessment result email failed', error);
        await ref.update({ resultEmailStatus: 'failed' }).catch(() => {});
      }
      if (result.expired) return res.status(410).json({ error: 'ASSESSMENT_TIME_EXPIRED' });
      return res.json({ score: result.score, passed: result.passed, certificateId: result.certificateId, pointsEarned: result.pointsEarned, pointsPossible: result.pointsPossible, bloomBreakdown: result.bloomBreakdown });
    } catch (error) {
      const route = error as Error & { status?: number };
      return res.status(isAuthTokenError(error) ? authErrorStatus(error) : route.status || 500).json({ error: route.status ? route.message : 'ASSESSMENT_SUBMIT_FAILED' });
    }
  });
}
import { confirmedFullName, validAccountName } from '../../../domain/src/auth/profileDetails';
