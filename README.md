# No Bench: Sports Streaming Subscriptions with Stripe Checkout

**Live demo: https://stripe-subscription-no-bench-demo.vercel.app**

No Bench is a demo subscription store for a global sports-streaming service. Customers pick a plan
(Standard or Premium), billed **monthly or annually**, in their **region's currency**. They pay on
**Stripe-hosted Checkout** with the payment methods people actually use in that region, then land on a
success page that confirms with Stripe that the payment went through.

> The demo runs in Stripe **test mode**: no real money moves and no real card is charged.
> Use the test card numbers below, never a real card.

## Try the Live Demo

1. Open https://stripe-subscription-no-bench-demo.vercel.app.
2. Pick a **region** (this sets the currency and local payment methods), then **Monthly** or **Annual**.
3. Click **Subscribe** on a plan. You're taken to Stripe's hosted Checkout page.
4. Pay with one of the test details below. Any email works; use any future expiry date, any CVC and any postal code.
5. You land back on the No Bench success page, which shows the plan, amount and subscription status.

| Scenario | What to Enter on Checkout | What You'll See |
|---|---|---|
| Successful payment | Card `4242 4242 4242 4242` | Success page: "Payment successful" |
| 3D Secure (bank verification) | Card `4000 0025 0000 3155` | A test authentication window; approve it, then the success page |
| Declined card | Card `4000 0000 0000 9995` | Checkout shows an error and lets you try again |
| Bank debit (region: Europe) | Choose SEPA Direct Debit, IBAN `DE89370400440532013000` | Success page: "Payment processing" (bank debits take days to clear) |
| Cancel | Click the back arrow at the top of Checkout | Back on the pricing page with a "Checkout canceled" message |

Which payment methods appear on Checkout depends on the region you picked and on your device and browser.
For example, Apple Pay only shows in Safari on Apple devices with a card in Wallet.

## How It Works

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

The React app and the Express API are deployed together on Vercel: the app as static files, the API as a
serverless function on the same domain.

Key design choices:

- **Checkout Sessions API, Stripe-hosted page.** Stripe handles the payment form, 3D Secure,
  wallets and local payment methods. Our server only creates the session.
- **Prices are looked up by `lookup_key`** (`standard_monthly`, `premium_annual`, …), so no
  Stripe IDs are hard-coded. The catalog is defined once in `server/src/plans.ts`.
- **The server decides the price.** The browser only sends a plan key and currency; the server
  validates both, and the amount always comes from Stripe.
- **The success page asks Stripe**, not the URL, whether the session is paid. It doesn't depend on webhooks.
- **Webhooks are verified and logged.** That's the place to save subscriptions to a database later.
- **Managed Payments is turned off on every session.** Some Stripe accounts now enable Managed Payments
  (Stripe as the merchant of record) by default. It requires a tax code on every product and supports
  only a short list of payment methods, which would remove most of the local methods below. This store
  is the merchant itself and chooses its own payment methods.

## Payment Methods, and Why

Fans subscribe from everywhere, and they convert best with the method they already use.
Checkout shows only methods that are **enabled on the Stripe account**, **valid for the currency and
the customer's country**, and **support recurring payments**. So every Price has local
currencies (`currency_options`), and the region picker charges in that currency.

| Region · Currency | Methods Offered |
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

- **Carrier billing** isn't offered by Stripe.
- **OXXO, Konbini, MobilePay and Canadian pre-authorized debit** aren't supported in Checkout's subscription mode.

## Project Layout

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

## Automated Tests

The tests need no Stripe account, API key or internet connection: they swap the Stripe client for a fake one.
With Node.js 20+ installed:

```sh
npm install
npm test
```

They check that:

- the server rejects plans and currencies the store doesn't sell, and bad or unknown session IDs
- a valid request creates a subscription Checkout Session with the right price, currency and return URLs
- `/api/plans` turns Stripe Prices into an amount per currency
- the success-page endpoint summarizes a paid session
- the webhook rejects unsigned events and accepts correctly signed ones (using Stripe's real signature code)
- prices are formatted in each region's style (`$9.99`, `9,99 €`, `R$ 49,90`)

Server tests are in `server/test/`; client tests sit next to the code they test.

## Running It Locally

Optional: the live demo above is all you need to try it. To run the code yourself, use your own Stripe
**test** key (the demo's key isn't in this repo), so plans and payments go to your own Stripe account:

```sh
npm install
echo "STRIPE_SECRET_KEY=sk_test_..." > .env  # use your own test key
npm run seed                                 # creates the plans in your Stripe account
npm run dev                                  # then visit http://localhost:5173
```
