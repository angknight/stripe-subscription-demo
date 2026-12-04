# No Bench: sports streaming subscriptions with Stripe Checkout

A demo subscription store for a global sports-streaming service. Customers pick a plan
(Standard or Premium), billed **monthly or annually**, in their **region's currency**. They pay on
**Stripe-hosted Checkout** with the payment methods people actually use there, then land on a
success page that confirms with Stripe that the payment went through.

> Runs in Stripe **test mode**. No real money moves. Pay with `4242 4242 4242 4242`, any future date, any CVC.

## How it works

```
 React app (client/)                 Express API (server/)                     Stripe
 ───────────────────                 ─────────────────────                     ──────
 PricingPage ── GET /api/plans ────▶ prices.list(lookup_keys) ───────────────▶ Products + Prices
   pick region + monthly/annual
   click Subscribe
             ── POST /api/checkout-sessions ▶ checkout.sessions.create ──────▶ hosted Checkout page
                { lookupKey, currency }         mode: 'subscription'             customer pays
 window.location = session.url ◀─── { url }                                          │
                                                                                     │ redirect
 SuccessPage (/success?session_id=cs_…) ◀────────────────────────────────────────────┘
             ── GET /api/checkout-sessions/:id ▶ checkout.sessions.retrieve ─▶ "complete" + "paid"?

                                     POST /api/webhook ◀──────────────────────── events (logged)
```

Key design choices:

- **Checkout Sessions API, Stripe-hosted page.** Stripe handles the payment form, 3D Secure,
  wallets and local payment methods. Our server only creates the session.
- **Managed Payments is turned off per session.** Some new Stripe accounts enable it by default; it makes
  Stripe the merchant of record and requires a tax code on every product. This demo is the merchant itself.
- **Prices are looked up by `lookup_key`** (`standard_monthly`, `premium_annual`, …), so no
  Stripe IDs are hard-coded. The catalog is defined once in `server/src/plans.ts`.
- **The server decides the price.** The browser only sends a plan key and currency; the server
  validates both and the amount always comes from Stripe.
- **The success page asks Stripe**, not the URL, whether the session is paid. It doesn't depend on webhooks.
- **Webhooks are verified and logged.** That's the place to save subscriptions to a database later.

## Payment methods, and why

Fans subscribe from everywhere, and they convert best with the method they already use.
Checkout shows only methods that are **enabled in the Dashboard**, **valid for the currency and
the customer's country**, and **support recurring payments**. So every Price has local
currencies (`currency_options`), and the region picker charges in that currency.

| Region · currency | Methods offered |
|---|---|
| Everywhere | Cards (credit, debit, **prepaid**), Apple Pay, Google Pay, Link |
| United States · USD | + ACH Direct Debit, PayPal, Cash App Pay, Amazon Pay |
| Europe · EUR | + SEPA Direct Debit, iDEAL, PayPal, Klarna, Revolut Pay |
| United Kingdom · GBP | + Bacs Direct Debit, PayPal, Revolut Pay, Klarna |
| Australia · AUD | + BECS Direct Debit, PayPal, Klarna |
| Switzerland · CHF | + TWINT |
| Poland · PLN | + BLIK |
| Brazil · BRL | + Boleto |

What's deliberately left out:

- **Carrier billing** is not offered by Stripe.
- **OXXO, Konbini, MobilePay and Canadian pre-authorized debit** aren't supported in Checkout's subscription mode.
- Some methods depend on the Stripe account's country. The Dashboard only lets you enable eligible ones.

## Project layout

```
api/index.ts                  Vercel entry: exports the Express app as a serverless function
server/
  scripts/seed.ts             Creates the Products and Prices in Stripe (npm run seed)
  src/
    plans.ts                  The catalog: plans, intervals, currencies, amounts
    config.ts                 Environment variables (the only place that reads process.env)
    stripe.ts                 The shared Stripe client
    app.ts                    Express app: middleware + routes
    index.ts                  Starts the server locally
    routes/plans.ts           GET  /api/plans
    routes/checkoutSessions.ts POST /api/checkout-sessions, GET /api/checkout-sessions/:id
    routes/webhook.ts         POST /api/webhook
  test/api.test.ts            API tests (Stripe is faked)
client/                       React app, built with Vite
  src/
    App.tsx                   Layout + routes (/ and /success)
    api.ts                    All calls to our API
    types.ts                  Shapes of the API responses
    format.ts                 Formats amounts in the customer's currency
    format.test.ts            Tests for format.ts
    index.css                 All styles; the color palette is the variables at the top
    config/brand.ts           Brand name and tagline
    config/regions.ts         Region picker options
    pages/PricingPage.tsx     Pick region, billing period and plan
    pages/SuccessPage.tsx     Confirms the payment with the server
    components/               Logo, PlanCard, BillingToggle, RegionPicker
```

## Run it locally

Prerequisites: Node.js 20+, the [Stripe CLI](https://docs.stripe.com/stripe-cli), and a Stripe account.

1. **Install packages**
   ```sh
   npm install
   ```
2. **Add your test keys.** Copy `.env.example` to `.env` and paste your **test** secret key from
   https://dashboard.stripe.com/test/apikeys.
3. **Create the catalog in Stripe**
   ```sh
   npm run seed
   ```
4. **Turn on payment methods** at https://dashboard.stripe.com/test/settings/payment_methods
   (see the table above).
5. **Forward webhooks** in a second terminal, and put the `whsec_…` it prints into `.env` as `STRIPE_WEBHOOK_SECRET`:
   ```sh
   stripe login
   stripe listen --forward-to localhost:4242/api/webhook
   ```
6. **Start the app** and open http://localhost:5173
   ```sh
   npm run dev
   ```

## Automated tests

```sh
npm test
```

The tests swap the Stripe client for a fake one, so they need no API key and no internet. They check that:

- the server rejects plans and currencies we don't sell, and bad or unknown session IDs
- a valid request creates a subscription Checkout Session with the right price, currency and return URLs
- `/api/plans` turns Stripe Prices into an amount per currency
- the success-page endpoint summarizes a paid session
- the webhook rejects unsigned events and accepts correctly signed ones (using Stripe's real signature code)
- prices are formatted in each region's style (`$9.99`, `9,99 €`, `R$ 49,90`)

Server tests are in `server/test/`; client tests sit next to the code they test.

## Test it manually

| Scenario | How |
|---|---|
| Successful card payment | `4242 4242 4242 4242` |
| 3D Secure authentication | `4000 0025 0000 3155` |
| Declined card | `4000 0000 0000 9995` |
| SEPA Direct Debit (region: Europe) | IBAN `DE89370400440532013000`, then the success page shows "processing" |
| Cancel | Click the back arrow on Checkout, which returns you to the pricing page |

Use any future expiry date, any CVC and any postal code.

## Deploy to Vercel (free)

1. Push this repo to GitHub.
2. On https://vercel.com, choose **Add New → Project** and import the repo. Leave the build settings
   as they are; `vercel.json` sets them.
3. Under **Environment Variables**, add `STRIPE_SECRET_KEY` (test key) and `NODEJS_HELPERS=0`. The second
   one lets the webhook read the raw request body.
4. Deploy. In the Stripe Dashboard, go to **Developers → Webhooks**, add an endpoint at
   `https://<your-app>.vercel.app/api/webhook` with the events below, then add its signing secret
   to Vercel as `STRIPE_WEBHOOK_SECRET` and redeploy.
   `checkout.session.completed`, `invoice.paid`, `invoice.payment_failed`,
   `customer.subscription.updated`, `customer.subscription.deleted`

`CLIENT_URL` is optional on Vercel; the server uses Vercel's production URL automatically.

## Next steps (not built yet)

- Customer Portal so subscribers can switch plans, update their card or cancel
- User accounts + a database that stores each user's subscription (fed by the webhook)
- Free trial, Adaptive Pricing for countries without local prices, embedded Checkout
