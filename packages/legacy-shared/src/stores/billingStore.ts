export type BillingState = {
  credits: number;
  selectedPackage: number | null;
};

export function createBillingState(overrides?: Partial<BillingState>): BillingState {
  return {
    credits: 72,
    selectedPackage: null,
    ...overrides,
  };
}

export function selectBillingPackage(state: BillingState, credits: number): BillingState {
  return { ...state, selectedPackage: credits };
}
