/**
 * Checkout Sessions: the heart of the integration.
 *
 * POST /api/checkout-sessions       Create a Stripe-hosted Checkout page for the chosen plan.
 * GET  /api/checkout-sessions/:id   Look up a finished session for the success page.
 */
import { Router } from 'express';
import Stripe from 'stripe';
import { config } from '../config.js';
import { stripe } from '../stripe.js';
import { ALL_LOOKUP_KEYS, isSupportedCurrency } from '../plans.js';

export const checkoutSessionsRouter = Router();

/**
 * Makes Stripe's hosted Checkout page look like No Bench instead of Stripe's plain default.
 * Set per session in code (rather than in the Dashboard) so it lives in the repo with the rest of
 * the design. Stripe's payment form (the right half) is always white, so the summary side uses a
 * light tint of the site's violet instead of the site's dark navy, and the button uses that navy.
 */
export const CHECKOUT_BRANDING: Stripe.Checkout.SessionCreateParams.BrandingSettings = {
  display_name: 'No Bench', // replaces the Stripe account name at the top of the page
  icon: { type: 'url', url: `${config.assetBaseUrl}/brand/icon.png` },
  background_color: '#f4f3ff', // a very light tint of --accent-2 (violet)
  button_color: '#0b0d24', // --bg: dark navy; Stripe picks white text for contrast
  font_family: 'inter',
  border_style: 'rounded',
};

/**
 * Create a Checkout Session.
 * Body: { lookupKey: "premium_annual", currency?: "eur" }
 * Returns: { url } (the React app sends the browser there)
 */
checkoutSessionsRouter.post('/', async (req, res) => {
  const { lookupKey, currency } = req.body ?? {};

  // Never trust the browser: only accept plans and currencies we actually sell.
  if (!ALL_LOOKUP_KEYS.includes(lookupKey)) {
    res.status(400).json({ error: 'Unknown plan.' });
    return;
  }
  if (currency !== undefined && !isSupportedCurrency(currency)) {
    res.status(400).json({ error: 'Unsupported currency.' });
    return;
  }

  // Find the Stripe Price for this plan. The amount comes from Stripe, never from the browser.
  // currency_options holds the amount in each currency (the Pix setup below needs the BRL one).
  const { data: prices } = await stripe.prices.list({ lookup_keys: [lookupKey], active: true, expand: ['data.currency_options'] });
  const price = prices[0];
  if (!price) {
    res.status(500).json({ error: 'Plan is not set up in Stripe. Run `npm run seed`.' });
    return;
  }

  const session = await stripe.checkout.sessions.create({
    // "subscription" mode: Checkout creates the Customer and the Subscription,
    // and charges the first invoice.
    mode: 'subscription',
    line_items: [{ price: price.id, quantity: 1 }],

    // Charge in the currency the customer picked (must exist in the Price's currency_options).
    // Local payment methods (SEPA, BLIK, Pix, ...) only appear for their own currency.
    // If no currency is given, Checkout picks one from the customer's location.
    currency,

    // We don't pass payment_method_types. Checkout shows every method that is
    // enabled in the Dashboard AND fits this currency, the customer's country,
    // and recurring payments (dynamic payment methods).

    // Managed Payments (Stripe as merchant of record) is on by default for some new accounts.
    // It requires a tax code on every product and decides which payment methods are allowed,
    // so we turn it off: this demo is the merchant and chooses its own payment methods.
    managed_payments: { enabled: false },

    branding_settings: CHECKOUT_BRANDING,

    // Pix (Brazil) renews through a "Pix Automático" mandate: the customer approves the
    // amount and schedule in their bank app once. Its defaults (up to R$400, monthly) don't fit
    // the annual plans, so we set the mandate to this plan's exact price and billing period.
    ...(currency === 'brl' && { payment_method_options: { pix: { mandate_options: pixMandateOptions(price) } } }),

    // Stripe replaces {CHECKOUT_SESSION_ID} with the real session ID when redirecting.
    success_url: `${config.clientUrl}/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${config.clientUrl}/?canceled=true`,
  });

  res.json({ url: session.url });
});

/** The Pix Automático mandate for a Price: its exact BRL amount, charged monthly or yearly. */
function pixMandateOptions(price: Stripe.Price): Stripe.Checkout.SessionCreateParams.PaymentMethodOptions.Pix.MandateOptions {
  return {
    amount: price.currency_options?.brl?.unit_amount ?? undefined,
    payment_schedule: price.recurring?.interval === 'year' ? 'yearly' : 'monthly',
  };
}

/**
 * Summarize a Checkout Session for the success page.
 * We ask Stripe directly instead of trusting the URL, so the page can't be faked
 * and doesn't depend on webhooks having arrived yet.
 */
checkoutSessionsRouter.get('/:id', async (req, res) => {
  const { id } = req.params;
  if (!id.startsWith('cs_')) {
    res.status(400).json({ error: 'Invalid session ID.' });
    return;
  }

  let session: Stripe.Checkout.Session;
  try {
    session = await stripe.checkout.sessions.retrieve(id, {
      expand: ['line_items', 'subscription'],
    });
  } catch (err) {
    // A made-up or mistyped ID: say so clearly instead of a generic server error.
    if (err instanceof Stripe.errors.StripeInvalidRequestError && err.code === 'resource_missing') {
      res.status(404).json({ error: 'Checkout session not found.' });
      return;
    }
    throw err; // anything else goes to the error handler in app.ts
  }

  const lineItem = session.line_items?.data[0];
  const subscription = session.subscription as Stripe.Subscription | null; // expanded above
  // The billing period lives on the subscription's item (one item: the plan they picked).
  const subscriptionItem = subscription?.items?.data[0];

  res.json({
    // "complete" once the customer finished Checkout.
    status: session.status,
    // "paid" when the money is in. "unpaid" for bank debits that take a few days to clear.
    paymentStatus: session.payment_status,
    customerEmail: session.customer_details?.email ?? null,
    planName: lineItem?.description ?? null,
    interval: lineItem?.price?.recurring?.interval ?? null,
    amountTotal: session.amount_total,
    currency: session.currency,
    subscriptionStatus: subscription?.status ?? null,
    // Dates are Unix timestamps in seconds, as Stripe sends them; the browser formats them.
    startDate: subscription?.start_date ?? null,
    // When the current period ends, Stripe charges for the next one.
    nextBillingDate: subscriptionItem?.current_period_end ?? null,
    // The plan's price in the customer's currency, which is what each renewal charges
    // (before any tax or discount, neither of which this demo uses).
    renewalAmount: lineItem?.amount_subtotal ?? null,
  });
});
