/** Authentication method and entry form do not complete first-time setup. */
export const NEW_PERSONAL_ACCOUNT_DEFAULTS = {
  persona: 'educator',
  accountRole: 'individual_creator',
  accountScope: 'individual',
  credits: 20,
  subscriptionTier: 'free',
  onboardingCompleted: false,
  exampleLessonsProvisioning: 'pending',
} as const;
