/**
 * GET /api/plans
 *
 * Returns the plans for the pricing page, with live prices fetched from Stripe.
 * Stripe is the source of truth for names and amounts, so the page always shows
 * exactly what Checkout will charge.
 */
import { Router } from 'express';
import type Stripe from 'stripe';
import { stripe } from '../stripe.js';
import { ALL_LOOKUP_KEYS, BILLING_INTERVALS, CATALOG, lookupKey, productId, type BillingInterval } from '../plans.js';

/** The shape the React app receives (mirrored in client/src/types.ts). */
interface PlanResponse {
  key: string;
  name: string;
  description: string;
  features: string[];
  prices: Record<BillingInterval, { lookupKey: string; amounts: Record<string, number> }>;
}

export const plansRouter = Router();

plansRouter.get('/', async (_req, res) => {
  // One API call fetches every Price we sell, found by lookup key.
  // `expand` asks Stripe to include the full Product and every currency's amount in the response.
  const { data: prices } = await stripe.prices.list({
    lookup_keys: ALL_LOOKUP_KEYS,
    active: true,
    expand: ['data.product', 'data.currency_options'],
  });

  const pricesByLookupKey = new Map(prices.map((price) => [price.lookup_key, price]));

  const plans: PlanResponse[] = [];
  for (const plan of CATALOG) {
    const monthly = pricesByLookupKey.get(lookupKey(plan.key, 'monthly'));
    const annual = pricesByLookupKey.get(lookupKey(plan.key, 'annual'));
    if (!monthly || !annual) {
      throw new Error(`Prices for "${plan.key}" not found in Stripe. Run \`npm run seed\` first.`);
    }

    const product = monthly.product as Stripe.Product; // expanded above
    if (product.id !== productId(plan.key)) {
      throw new Error(`Price ${monthly.id} belongs to an unexpected product (${product.id}).`);
    }

    plans.push({
      key: plan.key,
      name: product.name,
      description: product.description ?? '',
      features: product.marketing_features.map((feature) => feature.name ?? '').filter(Boolean),
      prices: Object.fromEntries(
        BILLING_INTERVALS.map((interval) => {
          const price = interval === 'monthly' ? monthly : annual;
          return [interval, { lookupKey: price.lookup_key!, amounts: amountsByCurrency(price) }];
        }),
      ) as PlanResponse['prices'],
    });
  }

  res.json(plans);
});

/** Turns a Price into { usd: 999, eur: 999, krw: 12900, ... } using its default currency plus currency_options. */
function amountsByCurrency(price: Stripe.Price): Record<string, number> {
  const amounts: Record<string, number> = {};
  if (price.unit_amount !== null) amounts[price.currency] = price.unit_amount;
  for (const [currency, option] of Object.entries(price.currency_options ?? {})) {
    if (option.unit_amount !== null) amounts[currency] = option.unit_amount;
  }
  return amounts;
}
