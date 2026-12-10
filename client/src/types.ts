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

/** Result of POST /api/account (server/src/routes/account.ts), shown on the account page. */
export interface Account {
  email: string;
  /** Newest first. Includes canceled ones. */
  subscriptions: AccountSubscription[];
  /** Newest first. */
  invoices: AccountInvoice[];
}

export interface AccountSubscription {
  id: string;
  planName: string;
  interval: 'day' | 'week' | 'month' | 'year' | null;
  /** Stripe's subscription status. */
  status: 'active' | 'trialing' | 'past_due' | 'canceled' | 'unpaid' | 'incomplete' | 'incomplete_expired' | 'paused';
  /** What each renewal charges, in the smallest currency unit. */
  amount: number | null;
  currency: string;
  /** Unix timestamp (seconds) when the current paid period ends: the next charge, or the cancel date. */
  currentPeriodEnd: number | null;
  /** True once the customer canceled: it ends at currentPeriodEnd instead of renewing. */
  cancelAtPeriodEnd: boolean;
  /** Unix timestamp (seconds) when a canceled subscription ended. */
  endedAt: number | null;
  created: number;
}

export interface AccountInvoice {
  id: string;
  number: string | null;
  /** Unix timestamp (seconds). */
  created: number;
  amountDue: number;
  amountPaid: number;
  currency: string;
  status: 'paid' | 'open' | 'void' | 'uncollectible' | null;
  /** Stripe-hosted invoice/receipt page. */
  hostedInvoiceUrl: string | null;
  invoicePdf: string | null;
}
