export type PlanId = 'free' | 'creator' | 'academy' | 'organisation';

export interface PlanDefinition {
  id: PlanId;
  name: string;
  monthlyAmountPaise: number | null;
  publishedVideos: number | null;
  monthlyLearners: number | null;
  monthlyCredits: number | null;
  signupCredits?: number;
  recommended?: boolean;
}

/** Launch defaults. Production may override monetary/catalog settings server-side. */
export const launchPlans: PlanDefinition[] = [
  { id: 'free', name: 'Free', monthlyAmountPaise: 0, publishedVideos: 2, monthlyLearners: 50, monthlyCredits: 10, signupCredits: 20 },
  { id: 'creator', name: 'Creator', monthlyAmountPaise: 79900, publishedVideos: 20, monthlyLearners: 500, monthlyCredits: 150, recommended: true },
  { id: 'academy', name: 'Academy', monthlyAmountPaise: 249900, publishedVideos: 100, monthlyLearners: 3000, monthlyCredits: 600 },
  { id: 'organisation', name: 'Organisation', monthlyAmountPaise: null, publishedVideos: null, monthlyLearners: null, monthlyCredits: null },
];

export const paidPlanIds: PlanId[] = ['creator', 'academy'];

export function canPublishProject(plan: PlanDefinition, publishedProjectIds: ReadonlySet<string>, projectId: string) {
  return publishedProjectIds.has(projectId) || plan.publishedVideos === null || publishedProjectIds.size < plan.publishedVideos;
}

export function canStartLearner(plan: PlanDefinition, count: number, alreadyCounted: boolean) {
  return alreadyCounted || plan.monthlyLearners === null || count < plan.monthlyLearners;
}
