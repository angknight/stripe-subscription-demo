/**
 * API tests. The real Stripe client is swapped for a fake (see vi.mock below), so each test
 * decides what "Stripe" returns and then checks what our server does with it.
 */
import Stripe from 'stripe';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, startServer, stopServer } from './helpers.js';

// Fake Stripe methods. vi.hoisted makes them exist before vi.mock runs.
const fakeStripe = vi.hoisted(() => ({
  prices: { list: vi.fn(), retrieve: vi.fn() },
  checkout: { sessions: { create: vi.fn(), retrieve: vi.fn() } },
  customers: { list: vi.fn() },
  subscriptions: { list: vi.fn(), retrieve: vi.fn(), update: vi.fn() },
  invoices: { list: vi.fn() },
  billingPortal: { sessions: { create: vi.fn() } },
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

describe('account routes', () => {
  /** A Stripe Subscription as the list/retrieve calls return it. */
  function fakeSubscription(id: string, customer: string, overrides: Record<string, unknown> = {}) {
    return {
      id,
      customer,
      status: 'active',
      currency: 'eur',
      cancel_at_period_end: false,
      ended_at: null,
      created: 1796385600,
      items: { data: [{ current_period_end: 1799064000, price: { id: 'price_premium_monthly' } }] },
      ...overrides,
    };
  }

  /** The Price the account route fetches to find the amount in the subscription's currency. */
  const premiumMonthlyPrice = {
    id: 'price_premium_monthly',
    lookup_key: 'premium_monthly',
    nickname: null,
    currency: 'usd',
    unit_amount: 2199,
    recurring: { interval: 'month' },
    currency_options: { usd: { unit_amount: 2199 }, eur: { unit_amount: 2099 } },
  };

  /** Customers with the email "fan@example.com": two, because each checkout creates a new Customer. */
  function fanHasTwoCustomers() {
    fakeStripe.customers.list.mockImplementation(async ({ email }: { email: string }) => ({
      data: email === 'fan@example.com' ? [{ id: 'cus_1' }, { id: 'cus_2' }] : [],
    }));
  }

  describe('POST /api/account', () => {
    it('rejects a missing or malformed email without calling Stripe', async () => {
      for (const json of [{}, { email: 'not-an-email' }, { email: 42 }]) {
        const { status, body } = await api('/api/account', { method: 'POST', json });
        expect(status).toBe(400);
        expect(body.error).toBe('Please enter a valid email address.');
      }
      expect(fakeStripe.customers.list).not.toHaveBeenCalled();
    });

    it('returns 404 when no Customer has that email', async () => {
      fakeStripe.customers.list.mockResolvedValue({ data: [] });

      const { status, body } = await api('/api/account', { method: 'POST', json: { email: 'nobody@example.com' } });

      expect(status).toBe(404);
      expect(body.error).toBe("We couldn't find a No Bench subscription for that email.");
    });

    it('also finds the Customer when the email is typed with capital letters', async () => {
      fanHasTwoCustomers();
      fakeStripe.subscriptions.list.mockResolvedValue({ data: [] });
      fakeStripe.invoices.list.mockResolvedValue({ data: [] });

      const { status } = await api('/api/account', { method: 'POST', json: { email: '  Fan@Example.com ' } });

      expect(status).toBe(200);
      expect(fakeStripe.customers.list).toHaveBeenCalledWith({ email: 'fan@example.com', limit: 100 });
    });

    it("merges every Customer's subscriptions and invoices, newest first, leaving out drafts", async () => {
      fanHasTwoCustomers();
      fakeStripe.subscriptions.list.mockImplementation(async ({ customer }: { customer: string }) => ({
        data:
          customer === 'cus_1'
            ? [fakeSubscription('sub_old', 'cus_1', { status: 'canceled', ended_at: 1790000000, created: 1780000000 })]
            : [fakeSubscription('sub_new', 'cus_2', { cancel_at_period_end: true })],
      }));
      fakeStripe.invoices.list.mockImplementation(async ({ customer }: { customer: string }) => ({
        data:
          customer === 'cus_1'
            ? [{ id: 'in_old', number: 'NB-0001', created: 1780000000, amount_due: 2099, amount_paid: 2099, currency: 'eur', status: 'paid', hosted_invoice_url: 'https://invoice.stripe.com/i/old', invoice_pdf: 'https://pay.stripe.com/old.pdf' }]
            : [
                { id: 'in_new', number: 'NB-0002', created: 1796385600, amount_due: 2099, amount_paid: 2099, currency: 'eur', status: 'paid', hosted_invoice_url: 'https://invoice.stripe.com/i/new', invoice_pdf: 'https://pay.stripe.com/new.pdf' },
                { id: 'in_draft', number: null, created: 1799064000, amount_due: 2099, amount_paid: 0, currency: 'eur', status: 'draft' },
              ],
      }));
      fakeStripe.prices.retrieve.mockResolvedValue(premiumMonthlyPrice);

      const { status, body } = await api('/api/account', { method: 'POST', json: { email: 'fan@example.com' } });

      expect(status).toBe(200);
      expect(fakeStripe.prices.retrieve).toHaveBeenCalledTimes(1); // both subscriptions share one Price
      expect(body.email).toBe('fan@example.com');
      expect(body.subscriptions.map((sub: { id: string }) => sub.id)).toEqual(['sub_new', 'sub_old']);
      expect(body.subscriptions[0]).toEqual({
        id: 'sub_new',
        planName: 'Premium',
        interval: 'month',
        status: 'active',
        amount: 2099, // the EUR amount, not the USD default
        currency: 'eur',
        currentPeriodEnd: 1799064000,
        cancelAtPeriodEnd: true,
        endedAt: null,
        created: 1796385600,
      });
      expect(body.invoices.map((invoice: { id: string }) => invoice.id)).toEqual(['in_new', 'in_old']);
      expect(body.invoices[0]).toEqual({
        id: 'in_new',
        number: 'NB-0002',
        created: 1796385600,
        amountDue: 2099,
        amountPaid: 2099,
        currency: 'eur',
        status: 'paid',
        hostedInvoiceUrl: 'https://invoice.stripe.com/i/new',
        invoicePdf: 'https://pay.stripe.com/new.pdf',
      });
    });
  });

  describe('POST /api/account/subscriptions/:id/cancel and /resume', () => {
    it('cancels at the end of the period', async () => {
      fanHasTwoCustomers();
      fakeStripe.subscriptions.retrieve.mockResolvedValue(fakeSubscription('sub_123', 'cus_2'));
      fakeStripe.subscriptions.update.mockResolvedValue(fakeSubscription('sub_123', 'cus_2', { cancel_at_period_end: true }));
      fakeStripe.prices.retrieve.mockResolvedValue(premiumMonthlyPrice);

      const { status, body } = await api('/api/account/subscriptions/sub_123/cancel', { method: 'POST', json: { email: 'fan@example.com' } });

      expect(status).toBe(200);
      expect(fakeStripe.subscriptions.update).toHaveBeenCalledWith('sub_123', { cancel_at_period_end: true });
      expect(body).toMatchObject({ id: 'sub_123', cancelAtPeriodEnd: true, currentPeriodEnd: 1799064000 });
    });

    it('resumes a subscription that was set to cancel', async () => {
      fanHasTwoCustomers();
      fakeStripe.subscriptions.retrieve.mockResolvedValue(fakeSubscription('sub_123', 'cus_1', { cancel_at_period_end: true }));
      fakeStripe.subscriptions.update.mockResolvedValue(fakeSubscription('sub_123', 'cus_1'));
      fakeStripe.prices.retrieve.mockResolvedValue(premiumMonthlyPrice);

      const { status, body } = await api('/api/account/subscriptions/sub_123/resume', { method: 'POST', json: { email: 'fan@example.com' } });

      expect(status).toBe(200);
      expect(fakeStripe.subscriptions.update).toHaveBeenCalledWith('sub_123', { cancel_at_period_end: false });
      expect(body.cancelAtPeriodEnd).toBe(false);
    });

    it("refuses to touch someone else's subscription", async () => {
      fanHasTwoCustomers();
      fakeStripe.subscriptions.retrieve.mockResolvedValue(fakeSubscription('sub_999', 'cus_someone_else'));

      const { status, body } = await api('/api/account/subscriptions/sub_999/cancel', { method: 'POST', json: { email: 'fan@example.com' } });

      expect(status).toBe(404);
      expect(body.error).toBe('Subscription not found.');
      expect(fakeStripe.subscriptions.update).not.toHaveBeenCalled();
    });

    it('returns 404 for a subscription ID Stripe does not know', async () => {
      fanHasTwoCustomers();
      fakeStripe.subscriptions.retrieve.mockRejectedValue(
        new Stripe.errors.StripeInvalidRequestError({ message: 'No such subscription', code: 'resource_missing', type: 'invalid_request_error' }),
      );

      const { status } = await api('/api/account/subscriptions/sub_missing/cancel', { method: 'POST', json: { email: 'fan@example.com' } });

      expect(status).toBe(404);
      expect(fakeStripe.subscriptions.update).not.toHaveBeenCalled();
    });

    it('refuses to cancel a subscription that has already ended', async () => {
      fanHasTwoCustomers();
      fakeStripe.subscriptions.retrieve.mockResolvedValue(fakeSubscription('sub_123', 'cus_1', { status: 'canceled' }));

      const { status, body } = await api('/api/account/subscriptions/sub_123/cancel', { method: 'POST', json: { email: 'fan@example.com' } });

      expect(status).toBe(400);
      expect(body.error).toBe('This subscription has already ended.');
      expect(fakeStripe.subscriptions.update).not.toHaveBeenCalled();
    });

    it('rejects IDs that are not subscription IDs, without calling Stripe', async () => {
      const { status } = await api('/api/account/subscriptions/cus_1/cancel', { method: 'POST', json: { email: 'fan@example.com' } });

      expect(status).toBe(400);
      expect(fakeStripe.subscriptions.retrieve).not.toHaveBeenCalled();
    });
  });

  describe('POST /api/account/portal-session', () => {
    it("opens the portal for the chosen subscription's Customer, returning to the account page", async () => {
      fanHasTwoCustomers();
      fakeStripe.subscriptions.retrieve.mockResolvedValue(fakeSubscription('sub_123', 'cus_2'));
      fakeStripe.billingPortal.sessions.create.mockResolvedValue({ url: 'https://billing.stripe.com/p/session/test_123' });

      const { status, body } = await api('/api/account/portal-session', {
        method: 'POST',
        json: { email: 'fan@example.com', subscriptionId: 'sub_123' },
      });

      expect(status).toBe(200);
      expect(body).toEqual({ url: 'https://billing.stripe.com/p/session/test_123' });
      // No `configuration`: the portal uses the default one set up in the Dashboard.
      expect(fakeStripe.billingPortal.sessions.create).toHaveBeenCalledWith({
        customer: 'cus_2',
        return_url: 'http://localhost:5173/account',
      });
    });

    it('without a subscription, picks the Customer whose running subscription is newest', async () => {
      fanHasTwoCustomers();
      fakeStripe.subscriptions.list.mockImplementation(async ({ customer }: { customer: string }) => ({
        data:
          customer === 'cus_1'
            ? [fakeSubscription('sub_running', 'cus_1', { created: 1790000000 })]
            : [fakeSubscription('sub_ended_newer', 'cus_2', { status: 'canceled', created: 1796000000 })],
      }));
      fakeStripe.billingPortal.sessions.create.mockResolvedValue({ url: 'https://billing.stripe.com/p/session/test_456' });

      const { status } = await api('/api/account/portal-session', { method: 'POST', json: { email: 'fan@example.com' } });

      expect(status).toBe(200);
      expect(fakeStripe.billingPortal.sessions.create).toHaveBeenCalledWith(expect.objectContaining({ customer: 'cus_1' }));
    });

    it('returns 404 when no Customer has that email', async () => {
      fakeStripe.customers.list.mockResolvedValue({ data: [] });

      const { status } = await api('/api/account/portal-session', { method: 'POST', json: { email: 'nobody@example.com' } });

      expect(status).toBe(404);
      expect(fakeStripe.billingPortal.sessions.create).not.toHaveBeenCalled();
    });

    it("refuses to open the portal for someone else's subscription", async () => {
      fanHasTwoCustomers();
      fakeStripe.subscriptions.retrieve.mockResolvedValue(fakeSubscription('sub_999', 'cus_someone_else'));

      const { status } = await api('/api/account/portal-session', {
        method: 'POST',
        json: { email: 'fan@example.com', subscriptionId: 'sub_999' },
      });

      expect(status).toBe(404);
      expect(fakeStripe.billingPortal.sessions.create).not.toHaveBeenCalled();
    });
  });
});
