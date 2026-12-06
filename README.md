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
- **Checkout is branded in code.** Each session sends `branding_settings` (name, icon, navy background,
  lime button, Inter font) so Stripe's hosted page matches the site, and each plan has a product image.
  The images are in `client/public/brand/`; Stripe loads them from the live site, since it can't reach localhost.
- **The success page asks Stripe**, not the URL, whether the session is paid. It doesn't depend on webhooks.
- **Webhooks are verified and logged.** That's the place to save subscriptions to a database later.
- **Managed Payments is turned off on every session.** Some Stripe accounts now enable Managed Payments
  (Stripe as the merchant of record) by default. It requires a tax code on every product and supports
  only a short list of payment methods, which would remove most of the local methods below. This store
  is the merchant itself and chooses its own payment methods.

## Payment Methods, and Why

Fans subscribe from everywhere, and they convert best with the method they already use.
The demo uses Stripe's **dynamic payment methods**: the code never lists payment methods
(no `payment_method_types`). Checkout shows a method only if it is:

1. **turned on in the Stripe Dashboard**,
2. **available to the business's country** (this demo's Stripe account is registered in the **US**),
3. **valid for the currency and the customer's country**, and
4. **supported for subscriptions in Checkout.**

Every Price has local currencies (`currency_options`), and the region picker charges in that
currency. **A region is listed only if it has at least one local payment method that passes all four
checks.** Regions where a US account could only add Klarna (UK, Australia, Switzerland, Canada,
the Nordics) aren't listed: cards and wallets already cover them.

| Region · Currency | Methods Offered |
|---|---|
| Everywhere | Cards (credit, debit, **prepaid**), Apple Pay, Google Pay, Link |
| United States · USD | + ACH Direct Debit, Cash App Pay, Amazon Pay, Klarna |
| Europe · EUR | + SEPA Direct Debit, iDEAL |
| Poland · PLN | + BLIK |
| Brazil · BRL | + Pix (renews automatically through a Pix Automático mandate) |
| South Korea · KRW | + Korean cards, Kakao Pay, Naver Pay |

Pix needs one extra setting: the customer approves a mandate (amount and schedule) in their bank app,
so the server sets it to the plan's exact BRL price and billing period.

Some of these methods are off by default. In the Dashboard's
[payment methods settings](https://dashboard.stripe.com/test/settings/payment_methods), turn on
**ACH Direct Debit**, **SEPA Direct Debit** (iDEAL renews through SEPA), **iDEAL** and
**South Korean cards**, and enable **recurring payments** for **BLIK** and **Pix**.

What's deliberately left out:

- **PayPal, Revolut Pay, TWINT, Bacs, BECS and Boleto** need a business registered in Europe, the UK,
  Australia or Brazil. A Stripe account registered there would unlock them.
- **UPI (India)** supports subscriptions for US businesses, but isn't available on this account yet.
- **Stablecoins (USD)** work in Checkout for US businesses, but subscriptions with them are in private
  preview: Stripe has to grant access first. Once granted, they'd appear in USD with no code change.
- **Bancontact** is turned on, but Checkout didn't offer it for these subscriptions in testing.
- **OXXO, Konbini, MobilePay, PAYCO, Samsung Pay and Canadian pre-authorized debit** aren't
  supported for subscriptions in Checkout.
- **Carrier billing** isn't offered by Stripe.

## Changing Prices

Stripe Prices can't be edited, so a price change takes two steps:

1. **New customers:** change the amounts in `server/src/plans.ts` and run `npm run seed`. The seed
   creates a new Price, moves the lookup key to it and archives the old one. The pricing page and
   Checkout find Prices by lookup key, so they use the new amount straight away.
2. **Existing subscribers** stay on the Price they signed up with until they're moved. Run
   `npm run migrate-prices` to preview the changes, then `npm run migrate-prices -- --apply` to make them.

The migration uses `proration_behavior: 'none'`: nobody is charged or credited when it runs. Each
subscriber finishes the period they've paid for at the old amount, and their next renewal uses the new
Price. The script skips subscriptions that won't renew, are set to cancel, are managed by a subscription
schedule, or are in a currency the new Price doesn't offer. Running it again only moves what's left.

With real customers, a price increase also needs notice: email subscribers before their first renewal
at the new amount (Stripe's `invoice.upcoming` webhook event is a good trigger).

## Project Layout

```
api/index.ts                  Vercel entry: exports the Express app as a serverless function
server/
  scripts/seed.ts             Creates the Products and Prices in Stripe (npm run seed)
  scripts/migrate-prices.ts   Moves existing subscriptions to the current Prices (npm run migrate-prices)
  src/
    plans.ts                  The catalog: plans, intervals, currencies, amounts
    priceMigration.ts         Decides which subscriptions migrate-prices moves
    config.ts                 Environment variables (the only place that reads process.env)
    stripe.ts                 The shared Stripe client
    app.ts                    Express app: middleware + routes
    index.ts                  Starts the server locally
    routes/plans.ts           GET  /api/plans
    routes/checkoutSessions.ts POST /api/checkout-sessions, GET /api/checkout-sessions/:id
    routes/webhook.ts         POST /api/webhook
  test/api.test.ts            API tests (Stripe is faked)
  test/priceMigration.test.ts Tests for priceMigration.ts
client/                       React app, built with Vite
  public/brand/               Checkout icon and plan images (Stripe loads them from the live site)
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
- paying in BRL sets the Pix mandate to the plan's exact price and billing period
- `/api/plans` turns Stripe Prices into an amount per currency
- the success-page endpoint summarizes a paid session
- a price migration moves each subscription to the current price for its plan and billing period, and
  skips ones already up to date, ending, schedule-managed, or in a currency the new price doesn't offer
- the webhook rejects unsigned events and accepts correctly signed ones (using Stripe's real signature code)
- prices are formatted in each region's style (`$9.99`, `9,99 €`, `R$ 49,90`), including the won, which has no cents (`₩12,900`)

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
