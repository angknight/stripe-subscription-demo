/**
 * The subscription catalog: the single source of truth for what we sell.
 *
 * The seed script (server/scripts/seed.ts) reads this file and creates matching
 * Products and Prices in Stripe. At runtime the app looks Prices up by their
 * `lookup_key` (for example "premium_annual"), so no Stripe price IDs are hard-coded anywhere.
 *
 * Amounts are in the currency's smallest unit (cents, pence, centavos...): 999 = 9.99.
 */

/** Currencies we price in. Each one unlocks that region's local payment methods in Checkout. */
export const SUPPORTED_CURRENCIES = ['usd', 'eur', 'gbp', 'aud', 'chf', 'pln', 'brl'] as const;
export type Currency = (typeof SUPPORTED_CURRENCIES)[number];

/** The first currency is the Price's default; the rest become its `currency_options`. */
export const DEFAULT_CURRENCY: Currency = 'usd';

export const BILLING_INTERVALS = ['monthly', 'annual'] as const;
export type BillingInterval = (typeof BILLING_INTERVALS)[number];

/** Maps our names to Stripe's `recurring.interval` values. */
export const STRIPE_INTERVAL: Record<BillingInterval, 'month' | 'year'> = {
  monthly: 'month',
  annual: 'year',
};

export interface CatalogPlan {
  /** Stable key. The Stripe Product ID is `streaming_<key>` (see productId below). */
  key: 'standard' | 'premium';
  name: string;
  description: string;
  /** Shown as bullet points on the pricing card (stored on the Stripe Product as marketing_features). */
  features: string[];
  /** Price per billing interval, per currency. Annual is roughly "2 months free". */
  prices: Record<BillingInterval, Record<Currency, number>>;
}

export const CATALOG: CatalogPlan[] = [
  {
    key: 'standard',
    name: 'Standard',
    description: 'Every live match, every sport, in HD.',
    features: ['All live events worldwide', 'Full HD streaming', '1 screen at a time', 'Match replays for 7 days'],
    prices: {
      monthly: { usd: 999, eur: 999, gbp: 899, aud: 1499, chf: 990, pln: 3999, brl: 4990 },
      annual: { usd: 9999, eur: 9999, gbp: 8999, aud: 14999, chf: 9900, pln: 39999, brl: 49900 },
    },
  },
  {
    key: 'premium',
    name: 'Premium',
    description: 'The full stadium experience, on every screen.',
    features: ['All live events worldwide', '4K Ultra HD streaming', '4 screens at a time', 'Unlimited match replays', 'Multiview: watch 4 games at once'],
    prices: {
      monthly: { usd: 1999, eur: 1999, gbp: 1799, aud: 2999, chf: 1990, pln: 7999, brl: 9990 },
      annual: { usd: 19999, eur: 19999, gbp: 17999, aud: 29999, chf: 19900, pln: 79999, brl: 99900 },
    },
  },
];

/** Builds a Price lookup key, e.g. lookupKey('premium', 'annual') === 'premium_annual'. */
export function lookupKey(planKey: CatalogPlan['key'], interval: BillingInterval): string {
  return `${planKey}_${interval}`;
}

/** Every lookup key we sell. Used to validate what the browser sends us. */
export const ALL_LOOKUP_KEYS = CATALOG.flatMap((plan) => BILLING_INTERVALS.map((interval) => lookupKey(plan.key, interval)));

export function isSupportedCurrency(value: unknown): value is Currency {
  return SUPPORTED_CURRENCIES.includes(value as Currency);
}

/** The Stripe Product ID for a plan. We choose the ID ourselves so the seed script can find it again. */
export function productId(planKey: CatalogPlan['key']): string {
  return `streaming_${planKey}`;
}
