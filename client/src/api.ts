/**
 * Every call the React app makes to our server lives here.
 * (The browser never talks to Stripe's API directly; our server does that with the secret key.)
 */
import type { Plan, SessionSummary } from './types';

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
