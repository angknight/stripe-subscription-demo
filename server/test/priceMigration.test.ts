/**
 * Tests for the price-migration planner. It never calls Stripe, so these just build plain
 * Price and Subscription objects and check which subscriptions it decides to move.
 */
import type Stripe from 'stripe';
import { describe, expect, it } from 'vitest';
import { amountIn, planMigration } from '../src/priceMigration.js';

function price(id: string, product: string, interval: 'month' | 'year', options: Record<string, number> = {}): Stripe.Price {
  return {
    id,
    product,
    currency: 'usd',
    unit_amount: 999,
    lookup_key: `${product}_${interval}`,
    recurring: { interval, interval_count: 1 },
    currency_options: Object.fromEntries(Object.entries(options).map(([currency, unit_amount]) => [currency, { unit_amount }])),
  } as unknown as Stripe.Price;
}

function subscription(id: string, itemPrice: Stripe.Price, overrides: Partial<Stripe.Subscription> = {}): Stripe.Subscription {
  return {
    id,
    status: 'active',
    currency: 'usd',
    cancel_at_period_end: false,
    schedule: null,
    items: { data: [{ id: `si_${id}`, price: itemPrice, quantity: 1 }] },
    ...overrides,
  } as unknown as Stripe.Subscription;
}

// "Old" Prices a subscriber signed up on, and the current ones that replaced them.
const oldMonthly = price('price_old_monthly', 'streaming_standard', 'month', { eur: 999 });
const oldAnnual = price('price_old_annual', 'streaming_standard', 'year');
const newMonthly = price('price_new_monthly', 'streaming_standard', 'month', { eur: 1299, krw: 15900 });
const newAnnual = price('price_new_annual', 'streaming_standard', 'year');
const current = [newMonthly, newAnnual];

describe('planMigration', () => {
  it('moves each subscription to the current price for the same plan and billing interval', () => {
    const plan = planMigration([subscription('sub_m', oldMonthly), subscription('sub_a', oldAnnual)], current);

    expect(plan.changes.map((change) => [change.subscription.id, change.items[0].toPrice.id])).toEqual([
      ['sub_m', 'price_new_monthly'],
      ['sub_a', 'price_new_annual'],
    ]);
    expect(plan.changes[0].items[0]).toMatchObject({ itemId: 'si_sub_m', fromPriceId: 'price_old_monthly' });
  });

  it('keeps the quantity, which Stripe would otherwise reset to 1', () => {
    const sub = subscription('sub_seats', oldMonthly);
    sub.items.data[0].quantity = 3;
    expect(planMigration([sub], current).changes[0].items[0].quantity).toBe(3);
  });

  it('leaves subscriptions already on the current price alone', () => {
    const plan = planMigration([subscription('sub_1', newMonthly)], current);
    expect(plan).toEqual({ changes: [], skipped: [], upToDate: ['sub_1'] });
  });

  it('moves non-USD subscriptions when the new price has their currency', () => {
    const plan = planMigration([subscription('sub_eur', oldMonthly, { currency: 'eur' })], current);
    expect(plan.changes).toHaveLength(1);
  });

  it('skips a subscription whose currency the new price no longer offers', () => {
    const plan = planMigration([subscription('sub_gbp', oldMonthly, { currency: 'gbp' })], current);
    expect(plan.changes).toEqual([]);
    expect(plan.skipped).toEqual([{ subscriptionId: 'sub_gbp', reason: 'the current streaming_standard_month price has no GBP amount' }]);
  });

  it("skips subscriptions that won't renew or are controlled by a schedule", () => {
    const plan = planMigration(
      [
        subscription('sub_canceled', oldMonthly, { status: 'canceled' }),
        subscription('sub_ending', oldMonthly, { cancel_at_period_end: true }),
        subscription('sub_scheduled', oldMonthly, { schedule: 'sub_sched_1' }),
      ],
      current,
    );
    expect(plan.changes).toEqual([]);
    expect(plan.skipped.map((s) => s.subscriptionId)).toEqual(['sub_canceled', 'sub_ending', 'sub_scheduled']);
  });

  it('skips a subscription on a plan that is no longer sold', () => {
    const retired = price('price_retired', 'streaming_family', 'month');
    const plan = planMigration([subscription('sub_old_plan', retired)], current);
    expect(plan.skipped).toEqual([{ subscriptionId: 'sub_old_plan', reason: "price price_retired isn't for a plan and interval we sell any more" }]);
  });
});

describe('amountIn', () => {
  it('reads the default currency and the extra currency options', () => {
    expect(amountIn(newMonthly, 'usd')).toBe(999);
    expect(amountIn(newMonthly, 'krw')).toBe(15900);
    expect(amountIn(newMonthly, 'gbp')).toBeNull();
  });
});
