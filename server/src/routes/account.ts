/**
 * The customer's account page: subscription status, billing history, cancel.
 *
 * POST /api/account                              Everything the account page shows, for one email.
 * POST /api/account/subscriptions/:id/cancel     Cancel at the end of the paid period.
 * POST /api/account/subscriptions/:id/resume     Undo that cancellation before the period ends.
 * POST /api/account/portal-session               Open Stripe's hosted customer portal instead.
 *
 * DEMO LOGIN: the customer just types the email they used at Checkout, and the browser sends it
 * with every request. There is no password or code, so anyone who knows the email can see and
 * cancel that subscription. That's acceptable in Stripe test mode only. A real app would first
 * prove the person owns the email (a one-time code or magic link), then keep them logged in with
 * a signed session cookie instead of trusting an email sent by the browser.
 *
 * Every route uses POST with the email in the JSON body (not GET /api/account?email=...),
 * so email addresses never appear in URLs, browser history or server logs.
 *
 * There's no database: Stripe already stores the Customers, Subscriptions and Invoices.
 */
import { Router, type Response } from 'express';
import type Stripe from 'stripe';
import { config } from '../config.js';
import { stripe } from '../stripe.js';
import { CATALOG } from '../plans.js';

export const accountRouter = Router();

/** One subscription as the account page receives it (mirrored in client/src/types.ts). */
interface AccountSubscription {
  id: string;
  planName: string;
  /** Stripe's billing interval: "month" or "year". */
  interval: string | null;
  /** Stripe's status: active, past_due, canceled, incomplete, ... */
  status: Stripe.Subscription.Status;
  /** What each renewal charges, in the smallest currency unit of `currency`. */
  amount: number | null;
  currency: string;
  /** Unix timestamp (seconds) when the current paid period ends: the next charge, or the cancel date. */
  currentPeriodEnd: number | null;
  /** True once the customer clicked Cancel: the subscription ends at currentPeriodEnd instead of renewing. */
  cancelAtPeriodEnd: boolean;
  /** Unix timestamp (seconds) when a canceled subscription ended. */
  endedAt: number | null;
  /** Unix timestamp (seconds) when it started. Used to show the newest first. */
  created: number;
}

/** One invoice (a bill, paid or not) for the billing history table. */
interface AccountInvoice {
  id: string;
  /** The customer-facing invoice number, e.g. "A1B2C3D4-0001". */
  number: string | null;
  /** Unix timestamp (seconds) when the invoice was created. */
  created: number;
  amountDue: number;
  amountPaid: number;
  currency: string;
  /** paid, open (waiting for payment), void or uncollectible. */
  status: Stripe.Invoice.Status | null;
  /** Stripe-hosted page showing the invoice or receipt. */
  hostedInvoiceUrl: string | null;
  /** Downloadable PDF of the invoice. */
  invoicePdf: string | null;
}

/** Subscriptions in these states are still running, so they can be canceled (or un-canceled). */
const CANCELABLE_STATUSES: Stripe.Subscription.Status[] = ['active', 'trialing', 'past_due'];

/**
 * POST /api/account
 * Body: { email: "fan@example.com" }
 * Returns: { email, subscriptions: AccountSubscription[], invoices: AccountInvoice[] }
 */
accountRouter.post('/', async (req, res) => {
  const email = readEmail(req.body, res);
  if (!email) return;

  const customerIds = await findCustomerIds(email);
  if (customerIds.length === 0) {
    res.status(404).json({ error: "We couldn't find a No Bench subscription for that email." });
    return;
  }

  // Checkout creates a new Customer for every checkout, so one email can have several.
  // Fetch each one's subscriptions and invoices in parallel, then merge them into one list.
  const perCustomer = await Promise.all(
    customerIds.map(async (customer) => {
      const [subscriptions, invoices] = await Promise.all([
        stripe.subscriptions.list({ customer, status: 'all', limit: 100 }),
        stripe.invoices.list({ customer, limit: 24 }),
      ]);
      return { subscriptions: subscriptions.data, invoices: invoices.data };
    }),
  );
  const subscriptions = perCustomer.flatMap((result) => result.subscriptions);
  const invoices = perCustomer.flatMap((result) => result.invoices);

  const summaries = await summarizeSubscriptions(subscriptions);

  res.json({
    email,
    // Newest first.
    subscriptions: summaries.sort((a, b) => b.created - a.created),
    invoices: invoices
      .filter((invoice) => invoice.status !== 'draft') // drafts aren't final bills yet, and have no receipt page
      .map(summarizeInvoice)
      .sort((a, b) => b.created - a.created),
  });
});

/**
 * POST /api/account/subscriptions/:id/cancel
 * Body: { email }
 * Cancels at the end of the period the customer already paid for: they keep watching until then,
 * nothing is refunded, and nothing more is charged. Returns the updated subscription.
 */
accountRouter.post('/subscriptions/:id/cancel', async (req, res) => {
  await setCancelAtPeriodEnd(req.params.id, req.body, res, true);
});

/**
 * POST /api/account/subscriptions/:id/resume
 * Body: { email }
 * Undoes a cancellation before the period ends, so the subscription renews as normal.
 */
accountRouter.post('/subscriptions/:id/resume', async (req, res) => {
  await setCancelAtPeriodEnd(req.params.id, req.body, res, false);
});

/**
 * POST /api/account/portal-session
 * Body: { email, subscriptionId? }
 * Returns: { url } (the React app sends the browser there)
 *
 * The customer portal is a Stripe-hosted account page: billing history, cancel, pause, update the
 * payment method. Which of those it offers is set in the Dashboard (Settings → Billing → Customer
 * portal), so there are no portal settings in this code: sessions use the Dashboard's default.
 *
 * The URL is short-lived and works once, so we create a fresh session every time. The portal's
 * "Return to No Bench" link brings the customer back to our account page (return_url).
 *
 * A portal session shows ONE Stripe Customer, but one email can have several (Checkout makes a new
 * Customer for every checkout). So:
 *   - with subscriptionId (the button on a subscription card): that subscription's Customer.
 *   - without it (logging in with "Stripe portal" picked): the Customer whose subscription is newest,
 *     preferring one that's still running.
 */
accountRouter.post('/portal-session', async (req, res) => {
  const email = readEmail(req.body, res);
  if (!email) return;

  let customer: string | undefined;
  const { subscriptionId } = req.body;
  if (subscriptionId !== undefined) {
    const subscription = await findOwnedSubscription(email, subscriptionId, res);
    if (!subscription) return;
    customer = customerIdOf(subscription);
  } else {
    customer = await newestCustomerId(email);
    if (!customer) {
      res.status(404).json({ error: "We couldn't find a No Bench subscription for that email." });
      return;
    }
  }

  const session = await stripe.billingPortal.sessions.create({
    customer,
    return_url: `${config.clientUrl}/account`,
  });
  res.json({ url: session.url });
});

/** Shared by cancel and resume: check the email owns the subscription, then flip cancel_at_period_end. */
async function setCancelAtPeriodEnd(subscriptionId: string, body: unknown, res: Response, cancel: boolean) {
  const email = readEmail(body, res);
  if (!email) return;

  const subscription = await findOwnedSubscription(email, subscriptionId, res);
  if (!subscription) return;

  if (!CANCELABLE_STATUSES.includes(subscription.status)) {
    res.status(400).json({ error: 'This subscription has already ended.' });
    return;
  }

  const updated = await stripe.subscriptions.update(subscriptionId, { cancel_at_period_end: cancel });
  const [summary] = await summarizeSubscriptions([updated]);
  res.json(summary);
}

/** Reads and checks the email from the request body. Sends a 400 and returns null if it's missing or malformed. */
function readEmail(body: unknown, res: Response): string | null {
  const email = (body as { email?: unknown } | undefined)?.email;
  if (typeof email !== 'string' || email.trim().length > 254 || !/^[^\s@]+@[^\s@]+$/.test(email.trim())) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return null;
  }
  return email.trim();
}

/**
 * Retrieves a subscription, but only if it belongs to one of this email's Customers.
 * Never trust the browser: someone else's subscription gets the same 404 as a made-up ID,
 * so it reveals nothing. Sends the error response and returns null if it isn't theirs.
 */
async function findOwnedSubscription(email: string, subscriptionId: unknown, res: Response): Promise<Stripe.Subscription | null> {
  if (typeof subscriptionId !== 'string' || !subscriptionId.startsWith('sub_')) {
    res.status(400).json({ error: 'Invalid subscription ID.' });
    return null;
  }
  const [customerIds, subscription] = await Promise.all([findCustomerIds(email), retrieveSubscription(subscriptionId)]);
  if (!subscription || !customerIds.includes(customerIdOf(subscription))) {
    res.status(404).json({ error: 'Subscription not found.' });
    return null;
  }
  return subscription;
}

/**
 * The Customer to open the portal for when no subscription was picked: the one with the newest
 * subscription that's still running, else the one with the newest subscription of any kind,
 * else any Customer with this email. Returns undefined if there's no Customer at all.
 */
async function newestCustomerId(email: string): Promise<string | undefined> {
  const customerIds = await findCustomerIds(email);
  if (customerIds.length === 0) return undefined;

  const lists = await Promise.all(customerIds.map((customer) => stripe.subscriptions.list({ customer, status: 'all', limit: 100 })));
  const newestFirst = lists.flatMap((list) => list.data).sort((a, b) => b.created - a.created);
  const pick = newestFirst.find((sub) => CANCELABLE_STATUSES.includes(sub.status)) ?? newestFirst[0];
  return pick ? customerIdOf(pick) : customerIds[0];
}

/**
 * Every Stripe Customer ID with this email.
 * Stripe's email filter is an exact, case-sensitive match, so we also try the all-lowercase
 * version: "Fan@Example.com" at login still finds a Customer saved as "fan@example.com".
 */
async function findCustomerIds(email: string): Promise<string[]> {
  const spellings = [...new Set([email, email.toLowerCase()])];
  const results = await Promise.all(spellings.map((spelling) => stripe.customers.list({ email: spelling, limit: 100 })));
  return [...new Set(results.flatMap((result) => result.data.map((customer) => customer.id)))];
}

/** Retrieves a subscription, or returns null if Stripe has no subscription with that ID. */
async function retrieveSubscription(id: string): Promise<Stripe.Subscription | null> {
  try {
    return await stripe.subscriptions.retrieve(id);
  } catch (err) {
    if ((err as Stripe.errors.StripeError).code === 'resource_missing') return null;
    throw err; // anything else goes to the error handler in app.ts
  }
}

/** A subscription's Customer ID (Stripe sends either the ID or the expanded Customer object). */
function customerIdOf(subscription: Stripe.Subscription): string {
  return typeof subscription.customer === 'string' ? subscription.customer : subscription.customer.id;
}

/**
 * Turns Stripe Subscriptions into what the account page shows.
 *
 * A Price's default `unit_amount` is in USD; other currencies' amounts are in its `currency_options`,
 * which Stripe only includes when asked. So we fetch each distinct Price once, with currency_options.
 * (Expanding them inside the subscriptions list would go deeper than Stripe's limit of 4 levels.)
 */
async function summarizeSubscriptions(subscriptions: Stripe.Subscription[]): Promise<AccountSubscription[]> {
  const priceIds = [...new Set(subscriptions.map((sub) => sub.items.data[0]?.price.id).filter((id): id is string => !!id))];
  const prices = await Promise.all(priceIds.map((id) => stripe.prices.retrieve(id, { expand: ['currency_options'] })));
  const pricesById = new Map(prices.map((price) => [price.id, price]));

  return subscriptions.map((subscription) => {
    // One item per subscription in this store: the plan they picked.
    const item = subscription.items.data[0];
    const price = item ? (pricesById.get(item.price.id) ?? item.price) : undefined;
    return {
      id: subscription.id,
      planName: planNameFor(price),
      interval: price?.recurring?.interval ?? null,
      status: subscription.status,
      amount: price ? amountIn(price, subscription.currency) : null,
      currency: subscription.currency,
      currentPeriodEnd: item?.current_period_end ?? null,
      cancelAtPeriodEnd: subscription.cancel_at_period_end,
      endedAt: subscription.ended_at,
      created: subscription.created,
    };
  });
}

/**
 * The plan's display name, from our catalog. Lookup keys look like "premium_annual",
 * so the part before the underscore is the plan key. Prices replaced by `npm run seed`
 * lose their lookup key, so those fall back to the Price's nickname or a generic label.
 */
function planNameFor(price: Stripe.Price | undefined): string {
  const planKey = price?.lookup_key?.split('_')[0];
  const plan = CATALOG.find((candidate) => candidate.key === planKey);
  return plan?.name ?? price?.nickname ?? 'Subscription';
}

/** A Price's amount in a given currency: its default amount, or the matching currency_options entry. */
function amountIn(price: Stripe.Price, currency: string): number | null {
  if (price.currency === currency) return price.unit_amount;
  return price.currency_options?.[currency]?.unit_amount ?? null;
}

function summarizeInvoice(invoice: Stripe.Invoice): AccountInvoice {
  return {
    id: invoice.id!,
    number: invoice.number,
    created: invoice.created,
    amountDue: invoice.amount_due,
    amountPaid: invoice.amount_paid,
    currency: invoice.currency,
    status: invoice.status,
    hostedInvoiceUrl: invoice.hosted_invoice_url ?? null,
    invoicePdf: invoice.invoice_pdf ?? null,
  };
}
