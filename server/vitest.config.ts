/**
 * Test settings for the server (run with `npm test`).
 * The tests replace the Stripe client with a fake one, so they need no real key and no internet.
 * These placeholder values only satisfy config.ts; they are never sent anywhere.
 */
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    env: {
      STRIPE_SECRET_KEY: 'sk_test_fake_key_for_tests',
      STRIPE_WEBHOOK_SECRET: 'whsec_fake_secret_for_tests',
      CLIENT_URL: 'http://localhost:5173',
    },
  },
});
