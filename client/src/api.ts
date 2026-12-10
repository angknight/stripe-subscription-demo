/**
 * Every call the React app makes to our server lives here.
 * (The browser never talks to Stripe's API directly; our server does that with the secret key.)
 */
import type { Account, AccountSubscription, Plan, SessionSummary } from './types';

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options?.headers },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(body.error ?? `Request failed (${response.status})`);
  }
  return body as T;
}

/** Plans and their prices, for the pricing page. */
export function getPlans(): Promise<Plan[]> {
  return request<Plan[]>('/api/plans');
}

/** Creates a Stripe Checkout Session and returns the URL of Stripe's hosted payment page. */
export async function createCheckoutSession(lookupKey: string, currency: string): Promise<string> {
  const { url } = await request<{ url: string }>('/api/checkout-sessions', {
    method: 'POST',
    body: JSON.stringify({ lookupKey, currency }),
  });
  return url;
}

/** Details of a finished checkout, for the success page. */
export function getCheckoutSession(sessionId: string): Promise<SessionSummary> {
  return request<SessionSummary>(`/api/checkout-sessions/${encodeURIComponent(sessionId)}`);
}

/*
 * Account page. Demo login: the email is the only proof of who's asking, so it's sent with every
 * request (in the body, so it never appears in a URL). See server/src/routes/account.ts.
 */

/** Subscriptions and billing history for an email. Fails with "We couldn't find..." if there are none. */
export function getAccount(email: string): Promise<Account> {
  return request<Account>('/api/account', { method: 'POST', body: JSON.stringify({ email }) });
}

/** Cancels at the end of the paid period. Returns the updated subscription. */
export function cancelSubscription(subscriptionId: string, email: string): Promise<AccountSubscription> {
  return request<AccountSubscription>(`/api/account/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`, {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

/** Undoes a cancellation so the subscription renews as normal. Returns the updated subscription. */
export function resumeSubscription(subscriptionId: string, email: string): Promise<AccountSubscription> {
  return request<AccountSubscription>(`/api/account/subscriptions/${encodeURIComponent(subscriptionId)}/resume`, {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

/**
 * Creates a Stripe customer portal session and returns its URL. Pass a subscription to open the
 * portal for that subscription's Customer; without one, the server picks the newest.
 */
export async function createPortalSession(email: string, subscriptionId?: string): Promise<string> {
  const { url } = await request<{ url: string }>('/api/account/portal-session', {
    method: 'POST',
    body: JSON.stringify({ email, subscriptionId }),
  });
  return url;
}
