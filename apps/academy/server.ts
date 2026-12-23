import { registerInteractiveAssets } from './interactiveAssets';
import {registerCapsules} from "./capsules";
import {registerCourseInteractionAssessment} from "./courseInteractionAssessment";
import express from 'express';
import { registerPasswordlessAuthRoutes } from '../../packages/infrastructure/src/server/passwordlessAuth';
import { registerStudioAssessments } from './studioAssessments';
import { registerStudioSharing } from './studioSharing';
import { registerStudioCourses } from './studioCourses';
import { registerCourseLibrary } from './courseLibrary';
import { registerStudioAssistant } from './studioAssistant';
import { registerAccountRoutes } from '../../packages/infrastructure/src/server/accountRoutes';
import { registerBillingRoutes, registerRazorpayWebhookRoute } from '../../packages/infrastructure/src/server/billingRoutes';
import { authenticateServerUser, type AuthenticatedRequest } from '../../packages/infrastructure/src/server/rbacMiddleware';
import { buildAccountAccess } from '../../packages/domain/src/auth/accountAccess';
import { registerAcademyAccess, registerAcademyStudioAccess, syncAcademyBootstrap } from './access';
import { registerAcademyInvitations } from './invitations';

export function createAcademyApi() {
  const app = express();
  app.use((_req, res, next) =>
    process.env.COGVERSE_PRODUCT === 'academy' ? next() : res.sendStatus(503),
  );
  registerRazorpayWebhookRoute(app);
  app.use(express.json({ limit: '2mb' }));
  registerPasswordlessAuthRoutes(app);
  registerAccountRoutes(app);
  registerAcademyAccess(app);
  registerAcademyInvitations(app);
  registerAcademyStudioAccess(app);
  registerStudioAssistant(app);
  registerStudioSharing(app);
  registerStudioCourses(app);
  registerCourseLibrary(app);
  registerStudioAssessments(app);
  registerCourseInteractionAssessment(app);
  registerCapsules(app);
  registerInteractiveAssets(app);
  registerBillingRoutes(app);
  app.get(
    '/api/rbac/me',
    authenticateServerUser,
    async (req: AuthenticatedRequest, res) => {
      const accountAccess = buildAccountAccess(req.accountResolution!);
      try {
        const profile = await syncAcademyBootstrap(req);
        res
        .set('Cache-Control', 'no-store')
        .json({ ...req.user, accountAccess, profile });
      } catch { res.status(503).json({ message: 'Unable to synchronize Academy administrator access. Please retry.' }); }
    },
  );
  app.use('/api', (_req,res) => res.status(404).json({message:'Unknown Academy endpoint.'}));
  return app;
}
