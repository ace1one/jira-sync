import { AsyncLocalStorage } from 'node:async_hooks';
import crypto from 'node:crypto';

// ---------------------------------------------------------------------------
// Per-request Jira credentials.
//
// The browser stores them in localStorage (settings drawer, first run) and
// sends them as headers on EVERY /api request:
//
//   X-Jira-Base-Url   e.g. https://your-company.atlassian.net
//   X-Jira-Email      your Atlassian account email
//   X-Jira-Api-Token  API token from id.atlassian.com
//
// The server never writes them to disk — they live only for the duration of
// the request. AsyncLocalStorage carries them through all the async Jira
// calls made while handling it.
//
// If the headers are missing, we fall back to the environment variables
// (JIRA_BASE_URL / JIRA_EMAIL / JIRA_API_TOKEN from .env) so local dev,
// scripts, and the smoke test keep working without a browser.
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

function envCreds() {
  const baseUrl = (process.env.JIRA_BASE_URL || '').replace(/\/+$/, '');
  const email = process.env.JIRA_EMAIL || '';
  const token = process.env.JIRA_API_TOKEN || '';
  return baseUrl && email && token ? { baseUrl, email, token, source: 'env' } : null;
}

/** Credentials for the current request: browser headers win, then .env fallback. */
export function getCredentials() {
  return store.getStore()?.creds || envCreds();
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