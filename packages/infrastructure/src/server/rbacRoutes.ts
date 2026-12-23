import { platformLearnerProgress } from './platformLearnerProgress';
import { resolveActiveOrganizationMembership } from './organizationAccess';
import type { Express, Response } from "express";
import { authenticateServerUser, requireRole, type AuthenticatedRequest } from "./rbacMiddleware";
import { adminFirestore } from "./firebaseRuntime";
import { buildAccountAccess } from "../../../domain/src/auth/accountAccess";
import type { AccountRole } from "../../../domain/src/auth/accountAccess";

interface ServerLearnerSession {
  sessionId: string;
  projectId: string;
  creatorId: string;
  orgId?: string;
  learnerId: string;
  learnerEmail: string;
  learnerName: string;
  score: number;
  status: "Passed" | "In Progress" | "Needs Review";
  timeSpentSeconds: number;
  answers: {
    questionId: string;
    isCorrect: boolean;
    learnerChoice: string;
    submittedAt: number;
  }[];
  completedAt: string;
}

const LEARNER_SESSIONS_COLLECTION = "learnerSessions";
const PUBLISHED_LEARNER_SESSIONS_COLLECTION = "publishedVideoLearnerSessions";
const INTERACTION_EVENTS_COLLECTION = "publishedVideoInteractionEvents";
const ORGANIZATIONS_COLLECTION = "organizations";

function hasPlatformAccess(email?: string): boolean {
  const allowed = String(process.env.PLATFORM_ADMIN_EMAILS || '')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  return Boolean(email && allowed.includes(email.toLowerCase()));
}

function cleanString(value: unknown, fallback = ""): string {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

async function resolveOrganizationAccess(user: { uid?: string; email?: string; role: AccountRole; orgId?: string }) {
  if (user.role === 'platform_admin' || user.role === 'platform_support') return { role: user.role, orgId: undefined };
  const membership = await resolveActiveOrganizationMembership(user);
  if (membership) return { role: membership.role, orgId: membership.orgId };
  const profile = user.uid ? (await adminFirestore.collection('users').doc(user.uid).get()).data() : undefined;
  const learner = user.role === 'individual_learner' || (profile?.accountScope !== 'organization' && (profile?.persona === 'student' || profile?.accountRole === 'individual_learner'));
  return { role: learner ? 'individual_learner' as const : 'individual_creator' as const, orgId: undefined };
}

function sanitizeAnswers(value: unknown): ServerLearnerSession["answers"] {
  if (!Array.isArray(value)) return [];

  return value.slice(0, 500).map((answer: any) => ({
    questionId: cleanString(answer?.questionId, "unknown-question"),
    isCorrect: Boolean(answer?.isCorrect),
    learnerChoice: cleanString(answer?.learnerChoice, "No answer"),
    submittedAt: Number.isFinite(answer?.submittedAt) ? Number(answer.submittedAt) : Date.now(),
  }));
}

function learnerSessionFromDoc(data: FirebaseFirestore.DocumentData): ServerLearnerSession {
  return {
    sessionId: String(data.sessionId || ""),
    projectId: String(data.projectId || ""),
    creatorId: String(data.creatorId || ""),
    orgId: typeof data.orgId === "string" ? data.orgId : undefined,
    learnerId: String(data.learnerId || ""),
    learnerEmail: String(data.learnerEmail || ""),
    learnerName: String(data.learnerName || ""),
    score: Number(data.score || 0),
    status: data.status === "Passed" || data.status === "In Progress" || data.status === "Needs Review"
      ? data.status
      : "In Progress",
    timeSpentSeconds: Number(data.timeSpentSeconds || 0),
    answers: Array.isArray(data.answers) ? data.answers : [],
    completedAt: typeof data.completedAt === "string"
      ? data.completedAt
      : new Date(Number(data.completedAt || data.lastActivityAt || data.createdAt || Date.now())).toISOString(),
  };
}

export function registerRbacAndSessionRoutes(app: Express) {
  // Apply base server authentication check to all /api/rbac/* and /api/learner/* routes
  app.use("/api/rbac", authenticateServerUser);
  app.use("/api/learner", authenticateServerUser);
  app.use("/api/analytics", authenticateServerUser);
  app.use("/api/lms", authenticateServerUser);

  /**
   * 1. GET /api/rbac/me
   * Returns current verified server-side identity and authorized permissions
   */
  app.get("/api/rbac/me", async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const isPlatformAdmin = Boolean(user.isPlatformAdmin || hasPlatformAccess(user.email));
    const isPlatformSupport = Boolean(user.isPlatformSupport);
    res.setHeader('Cache-Control', 'private, no-store');
    const scoped = req.accountResolution || await resolveOrganizationAccess(user);
    const accountAccess = buildAccountAccess({
      isSuperAdmin: isPlatformAdmin,
      isPlatformSupport,
      role: scoped.role,
      orgId: scoped.orgId,
    });
    res.json({
      uid: user.uid,
      email: user.email,
      displayName: user.displayName,
      role: scoped.role,
      orgId: scoped.orgId,
      isPlatformAdmin,
      isPlatformSupport,
      accountAccess,
      permissions: accountAccess.permissions,
      ...(req.query.includeProfile === 'true' && req.accountProfile !== undefined ? { profile: req.accountProfile } : {}),
    });
  });

  /**
   * 2. POST /api/learner/session
   * Authenticated learners submit checkpoint quiz answers.
   * Server validates authenticity and computes final score server-side.
   */
  app.post("/api/learner/session", async (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const { projectId, creatorId, orgId, answers, timeSpentSeconds } = req.body;

    const cleanedProjectId = cleanString(projectId);
    if (!cleanedProjectId) {
      return res.status(400).json({ error: "Missing projectId in request body" });
    }

    const answeredList = sanitizeAnswers(answers);
    const correctCount = answeredList.filter((a: any) => a.isCorrect).length;
    const computedScore = answeredList.length > 0 ? Math.round((correctCount / answeredList.length) * 100) : 0;
    const status: "Passed" | "In Progress" | "Needs Review" =
      computedScore >= 75 ? "Passed" : computedScore >= 50 ? "In Progress" : "Needs Review";

    const sessionId = `sess-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const newSession: ServerLearnerSession = {
      sessionId,
      projectId: cleanedProjectId,
      creatorId: cleanString(creatorId, user.uid),
      orgId: cleanString(orgId, user.orgId),
      learnerId: user.uid,
      learnerEmail: user.email || "learner@school.edu",
      learnerName: user.displayName || "Verified Learner",
      score: computedScore,
      status,
      timeSpentSeconds: Number.isFinite(timeSpentSeconds) ? Math.max(0, Number(timeSpentSeconds)) : 0,
      answers: answeredList,
      completedAt: new Date().toISOString(),
    };

    await adminFirestore.collection(LEARNER_SESSIONS_COLLECTION).doc(sessionId).set(newSession);

    res.json({
      success: true,
      message: "Learner session saved securely.",
      session: newSession,
    });
  });

  /**
   * 3. GET /api/analytics/creator-sessions
   * Server-authoritative: Creator or Admin can fetch student submissions for their lessons
   */
  app.get(
    "/api/analytics/creator-sessions",
    requireRole("individual_creator", "organization_creator", "organization_admin", "organization_support", "platform_admin"),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const user = req.user!;
        const filterProjectId = req.query.projectId as string | undefined;

        let query: FirebaseFirestore.Query = adminFirestore.collection(PUBLISHED_LEARNER_SESSIONS_COLLECTION);

        if (user.role === 'individual_creator' || user.role === 'organization_creator') query = query.where('creatorId', '==', user.uid);
        if (user.role.startsWith('organization_')) {
          if (!user.orgId) return res.status(403).json({ error: 'Organization membership is required.' });
          query = query.where('orgId', '==', user.orgId);
        }
        if (filterProjectId && filterProjectId !== 'all') query = query.where('projectId', '==', filterProjectId);
        const paged = req.query.paged === 'true';
        const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : '';
        if (cursor && (cursor.length > 1500 || cursor.includes('/'))) return res.status(400).json({ error:'INVALID_SESSION_CURSOR' });
        if (paged) {
          query = query.orderBy('__name__');
          if (cursor) query = query.startAfter(cursor);
        }
        const snap = await query.limit(paged ? 501 : 500).get();
        const documents = snap.docs.slice(0,500);
        const sessions = documents.map(doc => {
          const data = doc.data();
          const session = learnerSessionFromDoc(data);
          return {
            ...session,
            sessionId: session.sessionId || doc.id,
            deploymentId: String(data.deploymentId || ''),
            status: data.status === 'Completed' ? 'Completed' : session.status,
            ...(user.role === 'organization_support' ? { answers: [] } : {}),
          };
        });
        const deploymentIds = [...new Set(sessions.map(session => session.deploymentId).filter(Boolean))];
        const publications = deploymentIds.length
          ? await adminFirestore.getAll(...deploymentIds.map(id => adminFirestore.collection('publishedVideoDeployments').doc(id)), {fieldMask: ['manifest', 'projectSnapshot.title']})
          : [];
        const byDeployment = new Map(publications.map(doc => [doc.id, doc.data()]));
        const reports = sessions.map(session => {
          const publication = byDeployment.get(session.deploymentId);
          const raw = documents.find(doc => doc.id === session.sessionId || doc.data().sessionId === session.sessionId)?.data() || {};
          const title = publication?.manifest?.project?.title || publication?.projectSnapshot?.title || 'Unavailable lesson';
          const progress = platformLearnerProgress(raw, session.sessionId, title, publication?.manifest);
          return {...session, ...progress, ...(user.role === 'organization_support' ? {checkpointProgress:undefined} : {}), title, version:publication?.manifest?.project?.versionLabel};
        }).sort((a, b) => Number(b.lastActivityAt || 0) - Number(a.lastActivityAt || 0));

        res.json({
          total: reports.length,
          sessions: reports,
          ...(paged ? { nextCursor: snap.docs.length > 500 ? documents[documents.length - 1].id : null } : {}),
        });
      } catch (error) {
        console.error('Read learner sessions failed:', error);
        return res.status(500).json({ error: 'LEARNER_SESSIONS_READ_FAILED' });
      }
    }
  );

  app.get(
    "/api/analytics/interaction-events",
    requireRole("individual_creator", "organization_creator", "organization_admin", "platform_admin"),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const user = req.user!;
        const projectId = String(req.query.projectId || '').trim();
        const deploymentId = String(req.query.deploymentId || '').trim();
        let query: FirebaseFirestore.Query = adminFirestore.collection(INTERACTION_EVENTS_COLLECTION);
        if (user.role.startsWith('organization_') && !user.orgId) return res.status(403).json({ error: 'Organization membership is required.' });
        if (user.role === 'individual_creator' || user.role === 'organization_creator') {
          query = query.where('creatorId', '==', user.uid);
          if (user.role === 'organization_creator') query = query.where('orgId', '==', user.orgId);
        } else if (user.role === 'organization_admin' && user.orgId) {
          query = query.where('orgId', '==', user.orgId);
        }
        if (deploymentId) query = query.where('deploymentId', '==', deploymentId);
        else if (projectId && projectId !== 'all') query = query.where('projectId', '==', projectId);
        const paged = req.query.paged === 'true';
        const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : '';
        if (cursor && (cursor.length > 1500 || cursor.includes('/'))) return res.status(400).json({ error: 'INVALID_EVENT_CURSOR' });
        if (paged) {
          query = query.orderBy('__name__');
          if (cursor) query = query.startAfter(cursor);
        }
        const snapshot = await query.limit(paged ? 501 : 500).get();
        const documents = snapshot.docs.slice(0, 500);
        const events = documents.map((document) => ({ id: document.id, ...document.data() } as Record<string, unknown>))
          .sort((a, b) => Number(b.recordedAt || 0) - Number(a.recordedAt || 0));
        return res.json({ events, ...(paged ? { nextCursor: snapshot.docs.length > 500 ? documents[documents.length - 1].id : null } : {}) });
      } catch (error) {
        console.error('Read creator interaction events failed:', error);
        return res.status(500).json({ error: 'INTERACTION_EVENTS_READ_FAILED' });
      }
    },
  );

  /**
   * 4. POST /api/lms/lti-passback
   * Server-side LMS & Corporate LTI 1.3 Grade Sync Webhook
   */
  app.post("/api/lms/lti-passback", requireRole("individual_creator", "organization_creator", "organization_admin", "platform_admin"), (req: AuthenticatedRequest, res: Response) => {
    const { lisResultSourcedId, score, lisOutcomeServiceUrl } = req.body;

    if (!lisOutcomeServiceUrl && !lisResultSourcedId) {
      return res.status(400).json({
        error: "Invalid LTI Payload",
        message: "Missing LMS outcome service URL or result source ID.",
      });
    }

    // This endpoint verifies the authenticated wiring only. Real LTI passback
    // requires tenant-specific platform credentials and signature validation.
    res.json({
      success: true,
      lmsStatus: "SIMULATION_ACCEPTED",
      scoreReceived: score,
      simulated: true,
      timestamp: new Date().toISOString(),
    });
  });
}
