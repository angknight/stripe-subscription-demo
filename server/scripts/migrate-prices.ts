/**
 * Moves existing subscriptions onto the current Prices, starting at each one's next renewal.
 *
 * Run it with:  npm run migrate-prices             (preview: lists what would change, changes nothing)
 *               npm run migrate-prices -- --apply  (makes the changes)
 *
 * Use it after changing an amount in plans.ts and running `npm run seed`. The seed gives new
 * customers the new Price; this script moves everyone already subscribed. It's safe to run again:
 * subscriptions already on the current Price are skipped.
 *
 * Billing: we use proration_behavior 'none', so nobody is charged or credited now. The current
 * period stays at the amount they agreed to, and the next invoice uses the new Price.
 * With real customers you'd email them before an increase takes effect.
 */
import type Stripe from 'stripe';
import { config } from '../src/config.js';
import { stripe } from '../src/stripe.js';
import { ALL_LOOKUP_KEYS } from '../src/plans.js';
import { amountIn, planMigration } from '../src/priceMigration.js';

const apply = process.argv.includes('--apply');

async function main() {
  // This is a demo: never change subscriptions in a live account, where real customers would be billed.
  if (!config.stripeSecretKey.startsWith('sk_test_')) {
    throw new Error('STRIPE_SECRET_KEY must be a test key (sk_test_...). This script refuses to run in live mode.');
  }
  console.log(apply ? 'Moving subscriptions to the current prices (test mode)...\n' : 'Preview: nothing will be changed.\n');

  const { data: currentPrices } = await stripe.prices.list({
    lookup_keys: ALL_LOOKUP_KEYS,
    active: true,
    expand: ['data.currency_options'],
  });

  // The list leaves out canceled subscriptions; the auto-pager follows every page.
  const subscriptions: Stripe.Subscription[] = [];
  for await (const subscription of stripe.subscriptions.list({ limit: 100 })) subscriptions.push(subscription);

  const plan = planMigration(subscriptions, currentPrices);

  for (const { subscription, items } of plan.changes) {
    for (const item of items) {
      const oldPrice = await getPriceWithCurrencies(item.fromPriceId);
      const from = formatAmount(amountIn(oldPrice, subscription.currency), subscription.currency);
      const to = formatAmount(amountIn(item.toPrice, subscription.currency), subscription.currency);
      console.log(`${subscription.id}  ${item.toPrice.lookup_key}: ${from} -> ${to}${from === to ? ' (same amount, newer price)' : ''}`);
    }

    if (apply) {
      await stripe.subscriptions.update(subscription.id, {
        items: items.map((item) => ({ id: item.itemId, price: item.toPrice.id, quantity: item.quantity })),
        proration_behavior: 'none', // no charge or credit now; the change starts at the next renewal
      });
      console.log('  moved');
    }
  }

  for (const { subscriptionId, reason } of plan.skipped) console.log(`${subscriptionId}  skipped: ${reason}`);

  const moved = plan.changes.length;
  console.log(
    `\n${moved} ${apply ? 'moved' : 'to move'}, ${plan.upToDate.length} already up to date, ${plan.skipped.length} skipped.`,
  );
  if (!apply && moved > 0) console.log('Run again with --apply to make these changes: npm run migrate-prices -- --apply');
}

/** Old Prices are fetched one at a time (with their currency amounts), remembering each one. */
const priceCache = new Map<string, Promise<Stripe.Price>>();
function getPriceWithCurrencies(id: string): Promise<Stripe.Price> {
  if (!priceCache.has(id)) priceCache.set(id, stripe.prices.retrieve(id, { expand: ['currency_options'] }));
  return priceCache.get(id)!;
}

/** 1999 + "usd" -> "$19.99"; 25900 + "krw" -> "₩25,900" (the won has no cents). */
function formatAmount(amount: number | null, currency: string): string {
  if (amount === null) return '?';
  const format = new Intl.NumberFormat('en-US', { style: 'currency', currency });
  return format.format(amount / 10 ** (format.resolvedOptions().maximumFractionDigits ?? 2));
}

main().catch((err) => {
  console.error('\nMigration failed:', err.message);
  process.exit(1);
});
