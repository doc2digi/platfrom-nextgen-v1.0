import { registerLessonPreviewRoutes } from './lessonPreviewRoutes';
import { requestTiming } from './requestTiming';
import { registerLearnerFolderRoutes } from './learnerFolderRoutes';
import { registerLessonTransferRoutes } from './lessonTransferRoutes';
import { registerLessonAssignmentReporting } from './lessonAssignmentReporting';
import { registerProjectLibraryRoutes } from './projectLibraryRoutes';
import { registerLessonTemplateRoutes } from './lessonTemplateRoutes';
import { registerLmsRoutes } from './lmsRoutes';
import { registerVideoUploadRoutes } from './videoUploadRoutes';
import { registerLessonAssignmentRoutes } from "./lessonAssignmentRoutes";
import { registerSupportRoutes } from './supportRoutes';
import { registerMasteryRoutes } from './masteryRoutes';
import { registerLessonSharingRoutes } from "./lessonSharingRoutes";
import { registerLessonDeletionRoutes } from "./lessonDeletionRoutes";
import { registerLessonSessionLockRoutes } from "./lessonSessionLocks";
import express, { type NextFunction, type Request, type Response } from "express";
import { registerAuthHealthRoute } from "./auth";
import { registerCreditRoutes } from "./credits";
import { registerAiRoutes } from "./aiRoutes";
import { registerVideoProxyRoutes } from "./videoProxyRoutes";
import { validateAuthSetupOrThrow } from "./firebaseRuntime";
import { registerYouTubeRoutes } from "./youtubeRoutes";
import { registerRbacAndSessionRoutes } from "./rbacRoutes";
import { registerOrgRoutes } from "./orgRoutes";
import { registerDeploymentRoutes } from "./deploymentRoutes";
import { registerLearnerInviteRoutes } from "./learnerInviteRoutes";
import { registerPlatformRoutes } from "./platformRoutes";
import { registerBillingRoutes, registerRazorpayWebhookRoute } from "./billingRoutes";
import { registerWelcomeEmailRoutes } from "./welcomeEmailRoutes";
import { registerLearnerLibraryRoutes } from "./learnerLibraryRoutes";
import { registerAssessmentRoutes } from "./assessmentRoutes";
import { registerAuditMiddleware } from "./auditMiddleware";
import { registerAccountVerificationRoutes } from "./accountVerificationRoutes";
import { registerPasswordlessAuthRoutes } from "./passwordlessAuth";
import { registerPublicLessonRoutes } from "./publicLessonRoutes";
import { registerAccountRoutes } from "./accountRoutes";

export function createApiApp(product: 'vlearn' = 'vlearn') {
  if (product === 'vlearn' && process.env.COGVERSE_PRODUCT === 'academy') throw new Error('VLearn requires its own database configuration.');
  validateAuthSetupOrThrow();

  const app = express();
  app.use(requestTiming);
  app.use((_req, res, next) => {
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
    next();
  });
  // Razorpay signs the exact raw webhook body; this must run before JSON parsing.
  registerRazorpayWebhookRoute(app);
  if (process.env.TRUST_PROXY_HOPS)
    app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS));
  app.use(
    [
      "/api/auth/passwordless",
      "/api/public-lessons",
      "/api/public-learner-sessions",
    ],
    express.json({ limit: "32kb" }),
  );
  app.use(express.json({ limit: "6mb" }));
  registerAuditMiddleware(app);

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
  });

  registerLmsRoutes(app);
  registerAuthHealthRoute(app);
  registerAccountRoutes(app);
  registerProjectLibraryRoutes(app);
  registerLessonTemplateRoutes(app);
  registerLearnerFolderRoutes(app);
  registerLessonTransferRoutes(app);
  registerLessonPreviewRoutes(app);
  registerSupportRoutes(app);
  registerMasteryRoutes(app);
  registerCreditRoutes(app);
  registerAiRoutes(app);
  registerVideoProxyRoutes(app);
  registerVideoUploadRoutes(app);
  registerLessonAssignmentReporting(app);
  registerYouTubeRoutes(app);
  registerRbacAndSessionRoutes(app);
  registerOrgRoutes(app);
  registerDeploymentRoutes(app);
  registerLearnerInviteRoutes(app);
  registerLessonSessionLockRoutes(app);
  registerLearnerLibraryRoutes(app);
  registerLessonAssignmentRoutes(app);
  registerLessonSharingRoutes(app);
  registerLessonDeletionRoutes(app);
  registerAssessmentRoutes(app);
  registerPublicLessonRoutes(app);
  registerPlatformRoutes(app);
  registerBillingRoutes(app);
  registerWelcomeEmailRoutes(app);
  registerAccountVerificationRoutes(app);
  registerPasswordlessAuthRoutes(app);

  // API misses must never fall through to Vite or the production SPA shell.
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API_ROUTE_NOT_FOUND', message: 'This API endpoint is unavailable. Refresh the page and try again.' });
  });

  // Keep API failures machine-readable for the web client and Netlify function.
  app.use(
    (
      error: Error & { status?: number; type?: string },
      _req: Request,
      res: Response,
      next: NextFunction,
    ) => {
      if (res.headersSent) return next(error);
      if (error.type === "entity.parse.failed") {
        return res
          .status(400)
          .json({
            error: "INVALID_JSON",
            message: "The request body must be valid JSON.",
          });
      }

      console.error("Unhandled API error:", error);
      return res.status(error.status || 500).json({
        error: "API_REQUEST_FAILED",
        message: "The request could not be completed. Please try again.",
      });
    },
  );

  return app;
}
