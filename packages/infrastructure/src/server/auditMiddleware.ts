import type { Express, Request, Response, NextFunction } from 'express';
import { randomUUID } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { adminAuth, apiTraceFirestore } from './firebaseRuntime';

const API_REQUEST_TRACES = 'apiRequestTraces';
const API_TRACE_RETENTION_MS = 3 * 24 * 60 * 60 * 1000;

// Keep trace records useful and safe: request bodies may contain answers,
// tokens, transcripts, or payment data, so only operation metadata is kept.
const AUDITED_GET_PREFIXES = [
  '/api/admin/assessment-',
  '/api/platform',
  '/api/deployments',
  '/api/org',
  '/api/certificates',
  '/api/assessment',
  '/api/certification',
  '/api/learner',
  '/api/learner-sessions',
  '/api/billing',
];

function shouldAudit(req: Request) {
  if (!req.path.startsWith('/api/')) return false;
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return true;
  return req.method === 'GET' && AUDITED_GET_PREFIXES.some((prefix) => req.path.startsWith(prefix));
}

function requestIdFor(req: Request) {
  const supplied = String(req.headers['x-request-id'] || '').trim();
  return /^[a-zA-Z0-9._:-]{8,100}$/.test(supplied)
    ? supplied
    : `req_${randomUUID().replaceAll('-', '')}`;
}

function clientIp(req: Request) {
  // Do not trust arbitrary forwarded headers; the socket address is the value
  // available to this service unless a trusted proxy rewrites it upstream.
  return String(req.socket.remoteAddress || '').slice(0, 64);
}

export function registerAuditMiddleware(app: Express) {
  app.use(async (req: Request, res: Response, next: NextFunction) => {
    if (!shouldAudit(req)) return next();
    const requestId = requestIdFor(req);
    const startedAt = Date.now();
    res.setHeader('x-request-id', requestId);

    const token = String(req.headers.authorization || '').match(/^Bearer\s+(.+)$/i)?.[1];

    res.once('finish', () => {
      const finishedAt = Date.now();
      void (async () => {
        const requestWithActors = req as Request & {
          user?: { uid?: string; email?: string; orgId?: string; role?: string };
          auditActor?: { uid?: string; email?: string; orgId?: string; role?: string };
        };
        let user = requestWithActors.user || requestWithActors.auditActor;
        // Most routes supply their verified identity. Legacy routes resolve audit
        // attribution after the response so auditing never delays authorization.
        if (!user?.uid && token) {
          try {
            const decoded = await adminAuth.verifyIdToken(token);
            user = { uid: decoded.uid, email: decoded.email, role: typeof decoded.role === 'string' ? decoded.role : undefined };
          } catch { return; }
        }
        // Authentication middleware runs inside the route groups. This ensures
        // anonymous requests and health/static calls never create audit noise.
        if (!user?.uid || !req.path.startsWith('/api/')) return;

        const now = finishedAt;
        const trace = {
          id: `trace_${randomUUID().replaceAll('-', '')}`,
          organizationId: user.orgId || 'platform',
          actor: { uid: user.uid, email: user.email || '', role: user.role || 'unknown' },
          requestId,
          method: req.method,
          path: req.path.slice(0, 240),
          statusCode: res.statusCode,
          success: res.statusCode < 400,
          durationMs: finishedAt - startedAt,
          ip: clientIp(req),
          userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'].slice(0, 240) : '',
          createdAt: now,
          // Firestore TTL requires a timestamp field. Deletion is typically
          // completed shortly after this time rather than at the exact instant.
          expiresAt: Timestamp.fromMillis(now + API_TRACE_RETENTION_MS),
        };

        void apiTraceFirestore.collection(API_REQUEST_TRACES).doc(trace.id).set(trace).catch((error) => {
          console.error('Persist API request trace failed:', error);
        });
      })().catch(error => console.error('Resolve API audit attribution failed:', error));
    });
    next();
  });
}
