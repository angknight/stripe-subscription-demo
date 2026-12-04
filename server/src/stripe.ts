/**
 * The one shared Stripe client. Import `stripe` from here wherever you need to call Stripe.
 * The SDK pins the Stripe API version it was built for, so we don't set one manually.
 */
import Stripe from 'stripe';
import { config } from './config.js';

export const stripe = new Stripe(config.stripeSecretKey);
