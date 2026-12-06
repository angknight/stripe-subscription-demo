/**
 * API tests. The real Stripe client is swapped for a fake (see vi.mock below), so each test
 * decides what "Stripe" returns and then checks what our server does with it.
 */
import Stripe from 'stripe';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, startServer, stopServer } from './helpers.js';

// Fake Stripe methods. vi.hoisted makes them exist before vi.mock runs.
const fakeStripe = vi.hoisted(() => ({
  prices: { list: vi.fn() },
  checkout: { sessions: { create: vi.fn(), retrieve: vi.fn() } },
}));

// Replace server/src/stripe.ts. Webhook signature checks use the real Stripe library code,
// because that's exactly the logic we want to prove works.
vi.mock('../src/stripe.js', async () => {
  const { default: RealStripe } = await import('stripe');
  return { stripe: { ...fakeStripe, webhooks: new RealStripe('sk_test_fake').webhooks } };
});

/** A Stripe Price as the plans route receives it (product and currency_options expanded). */
function fakePrice(planKey: 'standard' | 'premium', interval: 'monthly' | 'annual', usd: number, eur: number) {
  return {
    id: `price_${planKey}_${interval}`,
    lookup_key: `${planKey}_${interval}`,
    currency: 'usd',
    unit_amount: usd,
    currency_options: { usd: { unit_amount: usd }, eur: { unit_amount: eur } },
    product: {
      id: `streaming_${planKey}`,
      name: planKey === 'standard' ? 'Standard' : 'Premium',
      description: `${planKey} plan`,
      marketing_features: [{ name: 'Live sports' }, { name: 'HD streaming' }],
    },
  };
}

beforeAll(startServer);
afterAll(stopServer);
beforeEach(() => {
  vi.clearAllMocks();
  // Keep the test output clean: the server logs errors and webhook events on purpose.
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

describe('GET /api/plans', () => {
  it('returns each plan with its features and an amount per currency', async () => {
    fakeStripe.prices.list.mockResolvedValue({
      data: [
        fakePrice('standard', 'monthly', 999, 999),
        fakePrice('standard', 'annual', 9999, 9999),
        fakePrice('premium', 'monthly', 1999, 1899),
        fakePrice('premium', 'annual', 19999, 18999),
      ],
    });

    const { status, body } = await api('/api/plans');

    expect(status).toBe(200);
    expect(body).toHaveLength(2);
    expect(body[1]).toEqual({
      key: 'premium',
      name: 'Premium',
      description: 'premium plan',
      features: ['Live sports', 'HD streaming'],
      prices: {
        monthly: { lookupKey: 'premium_monthly', amounts: { usd: 1999, eur: 1899 } },
        annual: { lookupKey: 'premium_annual', amounts: { usd: 19999, eur: 18999 } },
      },
    });
  });

  it('fails with a 500 if the catalog has not been seeded into Stripe', async () => {
    fakeStripe.prices.list.mockResolvedValue({ data: [] });

    const { status, body } = await api('/api/plans');

    expect(status).toBe(500);
    expect(body.error).toBe('Something went wrong. Please try again.');
  });
});

describe('POST /api/checkout-sessions', () => {
  it('rejects a plan we do not sell', async () => {
    const { status, body } = await api('/api/checkout-sessions', { method: 'POST', json: { lookupKey: 'free_forever' } });

    expect(status).toBe(400);
    expect(body.error).toBe('Unknown plan.');
    expect(fakeStripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it('rejects a currency we do not price in', async () => {
    const { status, body } = await api('/api/checkout-sessions', {
      method: 'POST',
      json: { lookupKey: 'standard_monthly', currency: 'jpy' },
    });

    expect(status).toBe(400);
    expect(body.error).toBe('Unsupported currency.');
    expect(fakeStripe.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it('creates a subscription Checkout Session with the Stripe price, currency and return URLs', async () => {
    fakeStripe.prices.list.mockResolvedValue({ data: [{ id: 'price_premium_annual' }] });
    fakeStripe.checkout.sessions.create.mockResolvedValue({ url: 'https://checkout.stripe.com/c/pay/cs_test_123' });

    const { status, body } = await api('/api/checkout-sessions', {
      method: 'POST',
      json: { lookupKey: 'premium_annual', currency: 'eur' },
    });

    expect(status).toBe(200);
    expect(body).toEqual({ url: 'https://checkout.stripe.com/c/pay/cs_test_123' });
    expect(fakeStripe.prices.list).toHaveBeenCalledWith({ lookup_keys: ['premium_annual'], active: true, expand: ['data.currency_options'] });
    expect(fakeStripe.checkout.sessions.create).toHaveBeenCalledWith({
      mode: 'subscription',
      line_items: [{ price: 'price_premium_annual', quantity: 1 }],
      currency: 'eur',
      managed_payments: { enabled: false },
      branding_settings: expect.objectContaining({ display_name: 'No Bench', background_color: '#f4f3ff', button_color: '#0b0d24' }),
      success_url: 'http://localhost:5173/success?session_id={CHECKOUT_SESSION_ID}',
      cancel_url: 'http://localhost:5173/?canceled=true',
    });
  });

  it('sets up a Pix mandate for the exact plan price and period when paying in BRL', async () => {
    fakeStripe.prices.list.mockResolvedValue({
      data: [{ id: 'price_premium_annual', recurring: { interval: 'year' }, currency_options: { brl: { unit_amount: 99900 } } }],
    });
    fakeStripe.checkout.sessions.create.mockResolvedValue({ url: 'https://checkout.stripe.com/c/pay/cs_test_456' });

    const { status } = await api('/api/checkout-sessions', { method: 'POST', json: { lookupKey: 'premium_annual', currency: 'brl' } });

    expect(status).toBe(200);
    expect(fakeStripe.checkout.sessions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        currency: 'brl',
        payment_method_options: {
          pix: { mandate_options: { amount: 99900, payment_schedule: 'yearly' } },
        },
      }),
    );
  });

  it('explains how to fix it when the plan is missing from Stripe', async () => {
    fakeStripe.prices.list.mockResolvedValue({ data: [] });

    const { status, body } = await api('/api/checkout-sessions', { method: 'POST', json: { lookupKey: 'standard_monthly' } });

    expect(status).toBe(500);
    expect(body.error).toBe('Plan is not set up in Stripe. Run `npm run seed`.');
  });
});

describe('GET /api/checkout-sessions/:id', () => {
  it('rejects IDs that are not Checkout Session IDs, without calling Stripe', async () => {
    const { status } = await api('/api/checkout-sessions/pi_123');

    expect(status).toBe(400);
    expect(fakeStripe.checkout.sessions.retrieve).not.toHaveBeenCalled();
  });

  it('returns 404 when Stripe has no such session', async () => {
    fakeStripe.checkout.sessions.retrieve.mockRejectedValue(
      new Stripe.errors.StripeInvalidRequestError({ message: 'No such checkout.session', code: 'resource_missing', type: 'invalid_request_error' }),
    );

    const { status, body } = await api('/api/checkout-sessions/cs_test_doesnotexist');

    expect(status).toBe(404);
    expect(body.error).toBe('Checkout session not found.');
  });

  it('summarizes a paid session for the success page', async () => {
    fakeStripe.checkout.sessions.retrieve.mockResolvedValue({
      status: 'complete',
      payment_status: 'paid',
      customer_details: { email: 'fan@example.com' },
      line_items: { data: [{ description: 'Premium', amount_subtotal: 19999, price: { recurring: { interval: 'year' } } }] },
      amount_total: 19999,
      currency: 'usd',
      subscription: { status: 'active', start_date: 1796385600, items: { data: [{ current_period_end: 1827921600 }] } },
    });

    const { status, body } = await api('/api/checkout-sessions/cs_test_123');

    expect(status).toBe(200);
    expect(fakeStripe.checkout.sessions.retrieve).toHaveBeenCalledWith('cs_test_123', { expand: ['line_items', 'subscription'] });
    expect(body).toEqual({
      status: 'complete',
      paymentStatus: 'paid',
      customerEmail: 'fan@example.com',
      planName: 'Premium',
      interval: 'year',
      amountTotal: 19999,
      currency: 'usd',
      subscriptionStatus: 'active',
      startDate: 1796385600,
      nextBillingDate: 1827921600,
      renewalAmount: 19999,
    });
  });
});

describe('POST /api/webhook', () => {
  const payload = JSON.stringify({ id: 'evt_123', object: 'event', type: 'invoice.paid', data: { object: { id: 'in_123' } } });

  it('rejects an event without a valid Stripe signature', async () => {
    const { status } = await api('/api/webhook', { method: 'POST', body: payload, headers: { 'Stripe-Signature': 't=1,v1=forged' } });

    expect(status).toBe(400);
  });

  it('accepts an event signed with the webhook secret', async () => {
    const signature = new Stripe('sk_test_fake').webhooks.generateTestHeaderString({
      payload,
      secret: 'whsec_fake_secret_for_tests', // same value as vitest.config.ts
    });

    const { status, body } = await api('/api/webhook', { method: 'POST', body: payload, headers: { 'Stripe-Signature': signature } });

    expect(status).toBe(200);
    expect(body).toEqual({ received: true });
  });
});
