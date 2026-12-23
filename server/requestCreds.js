import { AsyncLocalStorage } from 'node:async_hooks';
import crypto from 'node:crypto';

// ---------------------------------------------------------------------------
// Per-request Jira credentials — the ONLY source of credentials.
//
// The browser collects them in the first-run settings drawer, stores them in
// localStorage, and sends them as headers on EVERY /api request:
//
//   X-Jira-Base-Url   e.g. https://your-company.atlassian.net
//   X-Jira-Email      your Atlassian account email
//   X-Jira-Api-Token  API token from id.atlassian.com
//
// The server never writes them to disk and NEVER reads them from the
// environment: no headers means "not configured" and the app shows the
// connect drawer. (The smoke test in test/smoke.mjs reads .env only to
// simulate a browser that has already saved credentials.)
//
// AsyncLocalStorage carries the credentials through all the async Jira calls
// made while handling a request.
// ---------------------------------------------------------------------------

const store = new AsyncLocalStorage();

/** Express middleware: capture the request's Jira credentials into the ALS store. */
export function credsMiddleware(req, _res, next) {
  const header = (name) => {
    const v = req.headers[name];
    return typeof v === 'string' ? v.trim() : '';
  };
  const baseUrl = header('x-jira-base-url').replace(/\/+$/, '');
  const email = header('x-jira-email');
  const token = header('x-jira-api-token');
  const creds =
    baseUrl && email && token ? { baseUrl, email, token, source: 'request' } : null;
  store.run({ creds }, next);
}

/** Credentials for the current request, or null when the browser sent none. */
export function getCredentials() {
  return store.getStore()?.creds || null;
}

export function isConfigured() {
  return Boolean(getCredentials());
}

/**
 * Stable cache-key prefix derived from the credentials, so two different Jira
 * accounts never share cached responses on a shared deployment.
 */
export function credsFingerprint() {
  const c = getCredentials();
  if (!c) return 'noauth';
  return crypto
    .createHash('sha256')
    .update(`${c.baseUrl}|${c.email}|${c.token}`)
    .digest('hex')
    .slice(0, 16);
}
