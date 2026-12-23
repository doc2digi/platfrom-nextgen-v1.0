import type { PlanDefinition } from '../../../domain/src/billing/plans';
import { auth } from './firebase';

export interface BillingPack { id: string; label: string; credits: number; amountPaise: number; }
export interface BillingOwner { kind: 'individual' | 'organization'; id: string; label: string; }
export interface CheckoutOrder { orderId: string; keyId: string; amountPaise: number; currency: string; label: string; credits: number; owner: BillingOwner; }
export interface BillingContext { customer?: { name: string; email: string } | null; owner: BillingOwner; credits: number; plan: { id: string; name: string; monthlyCredits: number | null; publishedVideos: number | null; monthlyLearners: number | null }; subscription: { status?: string; pendingPlanId?: string; cancelAtPeriodEnd?: boolean } | null; usage: { publishedVideos: number; monthlyLearners: number }; renewalDate: string | null; }

function organizationBody(organizationId?: string) {
  const selectedOrganizationId = organizationId || new URLSearchParams(window.location.search).get('orgId') || undefined;
  return selectedOrganizationId ? { organizationId: selectedOrganizationId } : {};
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const token = await auth.currentUser?.getIdToken();
  const response = await fetch(path, { ...options, headers: { ...(options?.headers || {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
  const data = await response.json().catch(() => ({})) as T & { message?: string; error?: string };
  if (!response.ok) throw new Error(data.message || data.error || `Billing request failed (${response.status}).`);
  return data;
}

export async function fetchBillingCatalog() {
  return request<{ currency: 'INR'; packs: BillingPack[]; plans: (PlanDefinition & { checkoutAvailable: boolean })[] }>('/api/billing/catalog');
}

export function createSubscriptionCheckout(planId: string, organizationId?: string) {
  return request<{ subscriptionId: string; keyId: string; planId: string }>('/api/billing/subscriptions/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ planId, ...organizationBody(organizationId) }) });
}

export function verifySubscriptionCheckout(payment: { razorpay_subscription_id: string; razorpay_payment_id: string; razorpay_signature: string }) {
  return request<{ verified: boolean; message: string }>('/api/billing/subscriptions/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payment) });
}

export function changeSubscription(planId: string, organizationId?: string) {
  return request<{ message: string }>('/api/billing/subscriptions/change', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ planId, ...organizationBody(organizationId) }) });
}

export function fetchBillingContext(organizationId?: string) {
  const query = organizationId ? `?orgId=${encodeURIComponent(organizationId)}` : '';
  return request<BillingContext>(`/api/billing/context${query}`);
}

export function createCheckout(packId: string, organizationId?: string) {
  return request<CheckoutOrder>('/api/billing/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ packId, ...organizationBody(organizationId) }) });
}

export function verifyCheckoutPayment(payment: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) {
  return request<{ verified: boolean; message: string }>('/api/billing/verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payment) });
}
