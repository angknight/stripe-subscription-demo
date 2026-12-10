# No Bench: Sports Streaming Subscriptions with Stripe Checkout

**Live demo: https://stripe-subscription-no-bench-demo.vercel.app**

No Bench is a demo subscription store for a global sports-streaming service. Customers pick a plan
(Standard or Premium), billed **monthly or annually**, in their **region's currency**. They pay on
**Stripe-hosted Checkout** with the payment methods people actually use in that region, then land on a
success page that confirms with Stripe that the payment went through. Later, they can **log in** to see
their subscription status and billing history, and cancel, either on No Bench's own account page or on
**Stripe's hosted customer portal** (a switch on the login page picks which).

> The demo runs in Stripe **test mode**: no real money moves and no real card is charged.
> Use the test card numbers below, never a real card.

## Try the Live Demo

1. Open https://stripe-subscription-no-bench-demo.vercel.app.
2. Pick a **region** (this sets the currency and local payment methods), then **Monthly** or **Annual**.
3. Click **Subscribe** on a plan. You're taken to Stripe's hosted Checkout page.
4. Pay with one of the test details below. Any email works; use any future expiry date, any CVC and any postal code.
5. You land back on the No Bench success page, which shows the plan, amount and subscription status.
6. Click **Manage your subscription** (or **Log in** at the top of any page) and enter the email you used
   at Checkout. The account page shows each subscription's status and renewal date, the billing history
   with links to Stripe's invoices and PDFs, and a **Cancel subscription** button.
7. To compare with Stripe's ready-made version, set **Show my account on** to **Stripe portal** before
   logging in, or click **Manage in Stripe portal** on any subscription. **Return to No Bench** in the
   portal brings you back. The login page remembers your choice.

| Scenario | What to Enter on Checkout | What You'll See |
|---|---|---|
| Successful payment | Card `4242 4242 4242 4242` | Success page: "Payment successful" |
| 3D Secure (bank verification) | Card `4000 0025 0000 3155` | A test authentication window; approve it, then the success page |
| Declined card | Card `4000 0000 0000 9995` | Checkout shows an error and lets you try again |
| Bank debit (region: Europe) | Choose SEPA Direct Debit, IBAN `DE89370400440532013000` | Success page: "Payment processing" (bank debits take days to clear) |
| Cancel | Click the back arrow at the top of Checkout | Back on the pricing page with a "Checkout canceled" message |
| Cancel a subscription | **Log in** → **Cancel subscription** → **Yes, cancel** | "Canceled" badge and the date you can watch until; **Keep my subscription** undoes it |
| Stripe customer portal | **Log in** with **Stripe portal** selected | Stripe's hosted portal: your subscriptions, payment method, billing history, cancel or pause |

Which payment methods appear on Checkout depends on the region you picked and on your device and browser.
Wallets in particular vary: Stripe shows Apple Pay, Google Pay and Link only where your browser and device can use them.

### Test Approval Screens

Many payment methods need the customer to approve the payment somewhere else: in their bank, wallet or
pay-later app. In test mode there's no real app to send you to, so a stand-in screen appears instead.
These screens come from Stripe or its partners, not this app, and nothing is charged.

| What You See | Payment Methods | What to Do |
|---|---|---|
| Checkout sends you to a separate Stripe **"test payment page"** | Europe: iDEAL, Satispay · South Korea: Kakao Pay, Naver Pay, Local card (Korean cards) | **Authorize Test Payment** to succeed, or **Fail Test Payment** to test a failure |
| A pop-up over Checkout with a blurred QR code | Pix (Brazil) · Cash App Pay (US) | **Simulate scan** to approve; the **X** closes it without paying. For Pix, the button under the form says **Reveal QR Code** |
| A "Check your bank's app" pop-up | BLIK (Poland) | Type any 6-digit code, such as `123456`, before submitting. The test approves on its own after a few seconds |
| A grid of test banks inside Checkout | US bank account (ACH Direct Debit) | Pick a test bank, such as **Test (Non-OAuth)**, and follow its prompts |
| A separate **Amazon Pay Sandbox** window | Amazon Pay (US, button at the top of Checkout) | Sign in with an Amazon Pay sandbox account, or choose **Create your Amazon account** to make one |
| Klarna's test site, starting with a phone number | Klarna (US) | Follow Klarna's prompts using Stripe's [Klarna test data](https://docs.stripe.com/payments/klarna/accept-a-payment?payment-ui=checkout) |
| A **"3D Secure 2 Test Page"** pop-up | Card `4000 0025 0000 3155` | **Complete** to succeed, or **Fail** to test a failure |

Regular cards (such as `4242 4242 4242 4242`) and SEPA Direct Debit (you type an IBAN) go straight to the
success page with no approval screen. Apple Pay, Google Pay and Link open their own wallet or sign-in prompts.

After approving, you land on the success page. The Stripe test payment page also has a note about relying
on webhooks. It's aimed at developers: returning from the redirect doesn't prove the payment succeeded,
which is why the success page asks Stripe for the payment status.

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

 LoginPage / AccountPage
   type the email used at Checkout
             ── POST /api/account { email } ▶ customers.list(email) ──────────▶ Customers
                                               subscriptions.list, invoices.list   Subscriptions, Invoices
   click Cancel
             ── POST /api/account/subscriptions/:id/cancel ▶ subscriptions.update(cancel_at_period_end)
   pick "Stripe portal"
             ── POST /api/account/portal-session ▶ billingPortal.sessions.create ──▶ hosted customer portal
 window.location = session.url ◀─── { url }                       "Return to No Bench" ─▶ /account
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
- **Checkout is branded in code.** Each session sends `branding_settings` (name, icon, a light violet
  summary side, navy button, Inter font) so Stripe's hosted page matches the site. The icon is in
  `client/public/brand/`; Stripe loads it from the live site, since it can't reach localhost.
- **The success page asks Stripe**, not the URL, whether the session is paid. It doesn't depend on webhooks.
- **The account page reads straight from Stripe, with a demo login.** Stripe already stores the Customers,
  Subscriptions and Invoices, so there's no database. To log in, you type the email you used at Checkout,
  and the browser sends it with each request. There's no password or code, so anyone who knows the email
  could manage that subscription. That's acceptable only because the demo runs in test mode. A real app would
  first prove the email is yours (a one-time code or magic link), then keep you logged in with a signed
  session cookie. The server still checks that a subscription belongs to the email before changing it.
  Checkout creates a new Customer for each checkout, so the page gathers everything under that email.
- **Cancel takes effect at the end of the paid period** (`cancel_at_period_end`). The customer keeps
  watching until then, isn't charged again, and can undo it with **Keep my subscription**.
- **Two account pages, side by side.** No Bench's own page is built on the Stripe API: full control over
  the design and the flow, but every feature is code we maintain. **Stripe's customer portal** is almost
  no code (one API call creates a short-lived link), Stripe keeps it up to date, and its features are
  switched on in the Dashboard (Settings → Billing → Customer portal). This demo's portal also lets
  customers pause, update their payment method, edit their details, and say why they're canceling.
  Its name, logo and colors come from the account's Dashboard branding, not from code like Checkout's.
  A portal session shows one Stripe Customer, so with several Customers under one email, the portal
  opens for the one with the newest running subscription, or for the subscription whose button you click.
  If you change your email in the portal, log in with the new one afterwards.
- **Webhooks are verified and logged.** That's the place to save subscriptions to a database later.
- **The site works with a keyboard and screen readers.** Every control has a visible focus ring, the
  Monthly/Annual and account-page switches use the arrow keys like standard radio buttons, messages are
  announced when they appear, and colors meet WCAG AA contrast.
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
| Europe · EUR | + SEPA Direct Debit, iDEAL, Satispay |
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
    routes/account.ts         POST /api/account, .../subscriptions/:id/cancel and /resume, .../portal-session
  test/api.test.ts            API tests (Stripe is faked)
  test/priceMigration.test.ts Tests for priceMigration.ts
  test/helpers.ts             Shared test helpers
client/                       React app, built with Vite
  public/brand/               Checkout icon (Stripe loads it from the live site)
  src/
    App.tsx                   Layout + routes (/, /success, /login, /account)
    api.ts                    All calls to our API
    accountEmail.ts           Remembers the logged-in email for this browser tab
    accountView.ts            Remembers which account page to open (No Bench page or Stripe portal)
    types.ts                  Shapes of the API responses
    format.ts                 Formats amounts in the customer's currency
    format.test.ts            Tests for format.ts
    index.css                 All styles; the color palette is the variables at the top
    config/brand.ts           Brand name and tagline
    config/regions.ts         Region picker options
    pages/PricingPage.tsx     Pick region, billing period and plan
    pages/SuccessPage.tsx     Confirms the payment with the server
    pages/LoginPage.tsx       Demo login with the email used at Checkout
    pages/AccountPage.tsx     Subscription status, billing history, cancel
    components/               Logo, PlanCard, RegionPicker, SegmentedToggle (shared by
                              BillingToggle and the account page switch)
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
- the account endpoint finds every Customer with an email (whatever its capitalization), merges their
  subscriptions and invoices newest first, and shows each amount in the subscription's own currency
- cancel and resume set `cancel_at_period_end`, and refuse subscriptions that have ended or belong to another email
- a customer portal session opens for the right Customer and returns to the account page, and never for
  another email's subscription
- prices are formatted in each region's style (`$9.99`, `9,99 €`, `R$ 49,90`), including the won, which has no cents (`₩12,900`),
  and dates are written the local way (`December 4, 2026`, `4. Dezember 2026`)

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

For the **Stripe portal** option, turn on the customer portal once in your Dashboard
(Settings → Billing → Customer portal → Save). The code uses its default settings.
