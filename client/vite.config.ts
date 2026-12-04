/**
 * Vite builds the React app and runs the local dev server (http://localhost:5173).
 */
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // In development, forward /api requests to the Express server.
    // In production (Vercel), the API lives on the same domain, so no proxy is needed.
    proxy: { '/api': 'http://localhost:4242' },
  },
});
