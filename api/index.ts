/**
 * Vercel entry point. Vercel turns this file into a serverless function, and
 * vercel.json routes every /api/* request here. It's the same Express app that runs locally.
 */
import app from '../server/src/app.js';

export default app;
