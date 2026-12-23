import { getAccountLandingRoute } from '../../../domain/src/auth/accountAccess';
import type { Express, Response } from 'express';
import { authenticateServerUser, type AuthenticatedRequest } from './rbacMiddleware';
import { sendEmail, welcomeEmail } from './emailTemplates';

export function registerWelcomeEmailRoutes(app: Express) {
  app.post('/api/account/welcome-email', authenticateServerUser, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const email = String(req.user?.email || '').trim().toLowerCase();
      if (!email || !process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL) return res.json({ success: false, emailSent: false, reason: 'EMAIL_NOT_CONFIGURED' });
      const name = String(req.body?.name || req.user?.displayName || email.split('@')[0]).trim().slice(0, 120);
      const accountType = String(req.body?.accountType || 'individual_creator');
      const copy = accountType.endsWith('_learner') ? { role: 'Learner', title: 'Start learning with VLearn', body: 'Explore interactive courses, complete checkpoints, and keep your progress in one place.' } : accountType === 'organization_admin' ? { role: 'Organization Admin & Creator', title: 'Your organization workspace is ready', body: 'Create your organization, invite your team, and build engaging lessons from one workspace.' } : { role: 'Individual Creator', title: 'Your creator workspace is ready', body: 'Turn videos into interactive lessons, add checkpoints, and share them with learners.' };
      const origin = String(process.env.APP_ORIGIN || 'https://vlearn.cogverseai.com').replace(/\/$/, '');
      await sendEmail({ ...welcomeEmail({ name, role: copy.role, title: copy.title, body: copy.body, appUrl: `${origin}${getAccountLandingRoute(req.user!.role)}` }), to: email });
      return res.json({ success: true, emailSent: true });
    } catch (error) {
      console.error('Welcome email failed:', error);
      return res.json({ success: false, emailSent: false, reason: 'DELIVERY_FAILED' });
    }
  });
}
