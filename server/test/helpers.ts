/**
 * Shared test helpers: start the Express app on a random free port and call it with fetch.
 */
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import app from '../src/app.js';

let server: Server;
let baseUrl: string;

export async function startServer() {
  server = app.listen(0); // port 0 = any free port
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://localhost:${(server.address() as AddressInfo).port}`;
}

export async function stopServer() {
  await new Promise((resolve) => server.close(resolve));
}

/** Calls the API and returns the status code and body (parsed if it's JSON; the webhook replies in plain text). */
export async function api(path: string, options: { method?: string; json?: unknown; body?: string; headers?: Record<string, string> } = {}) {
  const response = await fetch(baseUrl + path, {
    method: options.method ?? 'GET',
    headers: { 'Content-Type': 'application/json', ...options.headers },
    body: options.json !== undefined ? JSON.stringify(options.json) : options.body,
  });
  const isJson = response.headers.get('content-type')?.includes('application/json');
  return { status: response.status, body: isJson ? await response.json() : await response.text() };
}
