/**
 * POST /api/webhook
 *
 * Stripe calls this URL when something happens (checkout finished, renewal paid, payment failed...).
 * For now we only verify and log events. This is where a real app would save the customer's
 * subscription to its database and grant or revoke access.
 *
 * Signature verification needs the request body exactly as Stripe sent it (raw bytes),
 * which is why app.ts mounts this route BEFORE the JSON body parser.
 */
import express, { Router } from 'express';
import { config } from '../config.js';
import { stripe } from '../stripe.js';

export const webhookRouter = Router();

webhookRouter.post('/', express.raw({ type: 'application/json' }), (req, res) => {
  if (!config.stripeWebhookSecret) {
    res.status(500).send('STRIPE_WEBHOOK_SECRET is not set.');
    return;
  }

  // Prove the request really came from Stripe. Rejects forged or tampered events.
  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'] as string, config.stripeWebhookSecret);
  } catch (err) {
    console.error('⚠️  Webhook signature verification failed:', (err as Error).message);
    res.status(400).send('Invalid signature.');
    return;
  }

  switch (event.type) {
    case 'checkout.session.completed':
      // Customer finished Checkout. A real app would link event.data.object.customer
      // and .subscription to the logged-in user here.
      console.log(`✅ Checkout completed: ${event.data.object.id} (subscription ${event.data.object.subscription})`);
      break;
    case 'invoice.paid':
      // Fires for the first payment AND every renewal: keep access active.
      console.log(`💰 Invoice paid: ${event.data.object.id}`);
      break;
    case 'invoice.payment_failed':
      // Renewal failed: subscription becomes past_due. Ask the customer to update their payment method.
      console.log(`❌ Invoice payment failed: ${event.data.object.id}`);
      break;
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
      console.log(`🔄 Subscription ${event.data.object.id} is now ${event.data.object.status}`);
      break;
    default:
      console.log(`Unhandled event type: ${event.type}`);
  }

  // Tell Stripe we received it, otherwise it keeps retrying.
  res.json({ received: true });
});
