/**
 * Creates the Products and Prices from server/src/plans.ts in your Stripe account.
 * Product images are loaded from the live demo site (see assetBaseUrl in src/config.ts).
 *
 * Run it with:  npm run seed
 *
 * Safe to run again: existing Products are updated, and a Price is only replaced
 * when its amounts in plans.ts changed (Stripe Prices can't be edited, so we create a
 * new one, move the lookup key to it, and archive the old one).
 */
import type Stripe from 'stripe';
import { config } from '../src/config.js';
import { stripe } from '../src/stripe.js';
import { BILLING_INTERVALS, CATALOG, DEFAULT_CURRENCY, STRIPE_INTERVAL, SUPPORTED_CURRENCIES, lookupKey, productId, type CatalogPlan, type Currency } from '../src/plans.js';

async function main() {
  // This is a demo: never create products in a live account, where customers could be charged real money.
  if (!config.stripeSecretKey.startsWith('sk_test_')) {
    throw new Error('STRIPE_SECRET_KEY must be a test key (sk_test_...). The seed script refuses to run in live mode.');
  }
  console.log('Seeding Stripe (test mode)...\n');

  for (const plan of CATALOG) {
    await upsertProduct(plan);
    for (const interval of BILLING_INTERVALS) {
      await upsertPrice(plan, interval);
    }
  }
  console.log('\nDone. Your catalog is ready.');
}

/** Create the Product, or update its name/description/features if it already exists. */
async function upsertProduct(plan: CatalogPlan) {
  const id = productId(plan.key);
  const fields = {
    name: plan.name,
    description: plan.description,
    marketing_features: plan.features.map((name) => ({ name })),
    images: [config.assetBaseUrl + plan.image],
  };

  try {
    await stripe.products.retrieve(id);
    await stripe.products.update(id, fields);
    console.log(`Product ${id}: updated`);
  } catch (err) {
    if ((err as Stripe.errors.StripeError).code !== 'resource_missing') throw err;
    await stripe.products.create({ id, ...fields });
    console.log(`Product ${id}: created`);
  }
}

/** Create the Price for one plan + interval, unless an identical one already exists. */
async function upsertPrice(plan: CatalogPlan, interval: (typeof BILLING_INTERVALS)[number]) {
  const key = lookupKey(plan.key, interval);
  const amounts = plan.prices[interval];

  const { data } = await stripe.prices.list({ lookup_keys: [key], expand: ['data.currency_options'] });
  const existing = data[0];

  if (existing && priceMatches(existing, plan, interval)) {
    console.log(`  Price ${key}: already up to date`);
    return;
  }

  // Every currency except the default goes into currency_options.
  const currencyOptions: Stripe.PriceCreateParams['currency_options'] = {};
  for (const currency of SUPPORTED_CURRENCIES) {
    if (currency !== DEFAULT_CURRENCY) currencyOptions[currency] = { unit_amount: amounts[currency] };
  }

  const price = await stripe.prices.create({
    product: productId(plan.key),
    currency: DEFAULT_CURRENCY,
    unit_amount: amounts[DEFAULT_CURRENCY],
    currency_options: currencyOptions,
    recurring: { interval: STRIPE_INTERVAL[interval] },
    lookup_key: key,
    transfer_lookup_key: true, // take the lookup key from the old Price, if there is one
  });

  if (existing) {
    await stripe.prices.update(existing.id, { active: false });
    console.log(`  Price ${key}: replaced (${existing.id} archived, new ${price.id})`);
  } else {
    console.log(`  Price ${key}: created ${price.id}`);
  }
}

/** True if the Stripe Price already has exactly the product, interval and amounts in plans.ts. */
function priceMatches(price: Stripe.Price, plan: CatalogPlan, interval: (typeof BILLING_INTERVALS)[number]): boolean {
  const amounts = plan.prices[interval];
  const stripeAmount = (currency: Currency) =>
    currency === price.currency ? price.unit_amount : price.currency_options?.[currency]?.unit_amount;

  return (
    price.active &&
    price.product === productId(plan.key) &&
    price.currency === DEFAULT_CURRENCY &&
    price.recurring?.interval === STRIPE_INTERVAL[interval] &&
    SUPPORTED_CURRENCIES.every((currency) => stripeAmount(currency) === amounts[currency])
  );
}

main().catch((err) => {
  console.error('\nSeeding failed:', err.message);
  process.exit(1);
});
