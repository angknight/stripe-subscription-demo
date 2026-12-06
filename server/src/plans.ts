/**
 * The subscription catalog: the single source of truth for what we sell.
 *
 * The seed script (server/scripts/seed.ts) reads this file and creates matching
 * Products and Prices in Stripe. At runtime the app looks Prices up by their
 * `lookup_key` (for example "premium_annual"), so no Stripe price IDs are hard-coded anywhere.
 *
 * Amounts are in the currency's smallest unit, the way Stripe expects them: 999 = $9.99.
 * The Korean won has no smaller unit, so KRW amounts are whole won: 12900 = ₩12,900.
 */

/**
 * Currencies we price in. Each one unlocks that region's local payment methods in Checkout.
 * A region is only listed if it has a local method that works for Checkout subscriptions AND
 * for a US-registered Stripe account (see "Payment Methods, and Why" in the README).
 */
export const SUPPORTED_CURRENCIES = ['usd', 'eur', 'pln', 'brl', 'krw'] as const;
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
  /** Picture shown next to the plan on Checkout. A path under client/public/, made into a full URL by the seed. */
  image: string;
  /** Price per billing interval, per currency. Annual is roughly "2 months free". */
  prices: Record<BillingInterval, Record<Currency, number>>;
}

export const CATALOG: CatalogPlan[] = [
  {
    key: 'standard',
    name: 'Standard',
    description: 'Every live match, every sport, in HD.',
    features: ['All live events worldwide', 'Full HD streaming', '1 screen at a time', 'Match replays for 7 days'],
    image: '/brand/standard.png',
    prices: {
      monthly: { usd: 1299, eur: 1299, pln: 5199, brl: 6490, krw: 16900 },
      annual: { usd: 12999, eur: 12999, pln: 51999, brl: 64900, krw: 169000 },
    },
  },
  {
    key: 'premium',
    name: 'Premium',
    description: 'The full stadium experience, on every screen.',
    features: ['All live events worldwide', '4K Ultra HD streaming', '4 screens at a time', 'Unlimited match replays', 'Multiview: watch 4 games at once'],
    image: '/brand/premium.png',
    prices: {
      monthly: { usd: 2199, eur: 2199, pln: 8799, brl: 10990, krw: 28900 },
      annual: { usd: 21999, eur: 21999, pln: 87999, brl: 109900, krw: 289000 },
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
