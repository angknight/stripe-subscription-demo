/**
 * Local development entry point: starts the Express server.
 * (On Vercel this file isn't used; see api/index.ts.)
 */
import app from './app.js';
import { config } from './config.js';

app.listen(config.port, () => {
  console.log(`API server running at http://localhost:${config.port}`);
});
