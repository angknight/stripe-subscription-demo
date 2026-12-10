/**
 * Builds the Express app: middleware + routes.
 *
 * This file does NOT start a server, so the same app runs in two places:
 *   - locally:   server/src/index.ts calls app.listen()
 *   - on Vercel: api/index.ts exports it as a serverless function
 */
import express, { type ErrorRequestHandler } from 'express';
import { webhookRouter } from './routes/webhook.js';
import { plansRouter } from './routes/plans.js';
import { checkoutSessionsRouter } from './routes/checkoutSessions.js';
import { accountRouter } from './routes/account.js';

const app = express();

// 1. Webhook first: it needs the raw request body, before express.json() parses it.
app.use('/api/webhook', webhookRouter);

// 2. Everything else receives JSON.
app.use(express.json());
app.use('/api/plans', plansRouter);
app.use('/api/checkout-sessions', checkoutSessionsRouter);
app.use('/api/account', accountRouter);

// 3. Any error thrown in a route ends up here. Log the details, send the browser a simple message.
const handleErrors: ErrorRequestHandler = (err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
};
app.use(handleErrors);

export default app;
