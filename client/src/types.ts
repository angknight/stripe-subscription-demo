/**
 * Shapes of the data the API returns. These mirror the server responses in
 * server/src/routes/plans.ts and server/src/routes/checkoutSessions.ts.
 */

export type BillingInterval = 'monthly' | 'annual';

/** One plan from GET /api/plans. */
export interface Plan {
  key: string;
  name: string;
  description: string;
  features: string[];
  prices: Record<BillingInterval, PlanPrice>;
}

export interface PlanPrice {
  /** What we send back when the customer subscribes, e.g. "premium_annual". */
  lookupKey: string;
  /** Amount in the smallest currency unit, per currency: { usd: 999, eur: 999, ... } */
  amounts: Record<string, number>;
}

/** Result of GET /api/checkout-sessions/:id, shown on the success page. */
export interface SessionSummary {
  status: 'open' | 'complete' | 'expired' | null;
  paymentStatus: 'paid' | 'unpaid' | 'no_payment_required';
  customerEmail: string | null;
  planName: string | null;
  interval: 'day' | 'week' | 'month' | 'year' | null;
  amountTotal: number | null;
  currency: string | null;
  subscriptionStatus: string | null;
  /** Unix timestamp (seconds) when the subscription started. */
  startDate: number | null;
  /** Unix timestamp (seconds) of the next charge. */
  nextBillingDate: number | null;
  /** What each renewal charges, in the smallest currency unit. */
  renewalAmount: number | null;
}
