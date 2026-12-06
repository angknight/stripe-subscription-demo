/**
 * Decides which subscriptions need moving to the current Prices (used by scripts/migrate-prices.ts).
 *
 * Why this exists: Stripe Prices can't be edited. When an amount in plans.ts changes, the seed
 * script creates a new Price and moves the lookup key to it, so NEW customers pay the new amount.
 * Existing subscriptions stay on the old Price until they're moved, which is what this plans.
 *
 * This file only decides; it never calls Stripe, so it's easy to test.
 */
import type Stripe from 'stripe';

/** Statuses that will renew. Others (canceled, incomplete, unpaid...) are left alone. */
const RENEWING_STATUSES: Stripe.Subscription.Status[] = ['active', 'trialing', 'past_due'];

export interface ItemChange {
  itemId: string;
  fromPriceId: string;
  toPrice: Stripe.Price;
  /** Sent with the update: Stripe resets the quantity to 1 when a price changes unless you pass it. */
  quantity: number;
}

export interface PlannedChange {
  subscription: Stripe.Subscription;
  items: ItemChange[];
}

export interface Skipped {
  subscriptionId: string;
  reason: string;
}

export interface MigrationPlan {
  changes: PlannedChange[];
  skipped: Skipped[];
  /** IDs of subscriptions already on the current Prices. */
  upToDate: string[];
}

/** A Price's amount in one currency, or null if it isn't priced in that currency. */
export function amountIn(price: Stripe.Price, currency: string): number | null {
  if (price.currency === currency) return price.unit_amount;
  return price.currency_options?.[currency]?.unit_amount ?? null;
}

/**
 * Matches each subscription item to the current Price for the same Product and billing interval.
 * `currentPrices` are the active Prices found by lookup key, with `currency_options` expanded.
 */
export function planMigration(subscriptions: Stripe.Subscription[], currentPrices: Stripe.Price[]): MigrationPlan {
  const plan: MigrationPlan = { changes: [], skipped: [], upToDate: [] };

  for (const subscription of subscriptions) {
    const skip = (reason: string) => plan.skipped.push({ subscriptionId: subscription.id, reason });

    if (!RENEWING_STATUSES.includes(subscription.status)) {
      skip(`status is ${subscription.status}, so it won't renew`);
      continue;
    }
    if (subscription.cancel_at_period_end) {
      skip('set to cancel at the end of the period, so there is no renewal to change');
      continue;
    }
    // A schedule controls the subscription's future phases; editing the subscription directly would fight it.
    if (subscription.schedule) {
      skip('managed by a subscription schedule');
      continue;
    }

    const items: ItemChange[] = [];
    let problem: string | null = null;

    for (const item of subscription.items.data) {
      const current = findCurrentPrice(item.price, currentPrices);
      if (!current) {
        problem = `price ${item.price.id} isn't for a plan and interval we sell any more`;
        break;
      }
      // A subscription keeps its currency, so the new Price must have an amount in it.
      if (amountIn(current, subscription.currency) === null) {
        problem = `the current ${current.lookup_key} price has no ${subscription.currency.toUpperCase()} amount`;
        break;
      }
      if (current.id !== item.price.id) {
        items.push({ itemId: item.id, fromPriceId: item.price.id, toPrice: current, quantity: item.quantity ?? 1 });
      }
    }

    if (problem) skip(problem);
    else if (items.length === 0) plan.upToDate.push(subscription.id);
    else plan.changes.push({ subscription, items });
  }

  return plan;
}

/** The current Price with the same Product and billing interval as `oldPrice`. */
function findCurrentPrice(oldPrice: Stripe.Price, currentPrices: Stripe.Price[]): Stripe.Price | undefined {
  const productOf = (price: Stripe.Price) => (typeof price.product === 'string' ? price.product : price.product.id);
  return currentPrices.find(
    (price) =>
      productOf(price) === productOf(oldPrice) &&
      price.recurring?.interval === oldPrice.recurring?.interval &&
      price.recurring?.interval_count === oldPrice.recurring?.interval_count,
  );
}
