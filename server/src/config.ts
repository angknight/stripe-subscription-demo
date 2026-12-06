/**
 * All environment variables are read here, in one place.
 * Every other file imports `config` instead of touching process.env directly.
 */
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';

// Load the .env file at the repo root (two folders up from this file).
// On Vercel there is no .env file; variables come from the project settings instead.
dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)), quiet: true });

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing environment variable ${name}. Add it to a .env file in the project root, e.g. STRIPE_SECRET_KEY=sk_test_...`);
  }
  return value;
}

/**
 * The public URL of the React app. Stripe redirects customers here after checkout.
 * Order of preference:
 *   1. CLIENT_URL if you set it
 *   2. On Vercel, the production URL Vercel provides automatically
 *   3. The local Vite dev server
 */
function getClientUrl(): string {
  if (process.env.CLIENT_URL) return process.env.CLIENT_URL;
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return 'http://localhost:5173';
}

/**
 * The public site Stripe loads our images from (Checkout icon, product pictures). Stripe's servers
 * can't reach localhost, so local runs (and the seed script) use the live demo's copies.
 * The images themselves are in client/public/brand/.
 */
const LIVE_DEMO_URL = 'https://stripe-subscription-no-bench-demo.vercel.app';
function getAssetBaseUrl(): string {
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return LIVE_DEMO_URL;
}

export const config = {
  stripeSecretKey: requireEnv('STRIPE_SECRET_KEY'),
  // Optional at startup so the app runs before you've set up webhooks.
  // The webhook route refuses events until it's set.
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET ?? '',
  clientUrl: getClientUrl(),
  assetBaseUrl: getAssetBaseUrl(),
  port: Number(process.env.PORT ?? 4242),
};
