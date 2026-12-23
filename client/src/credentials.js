// ---------------------------------------------------------------------------
// Jira credentials entered in the settings drawer (first run).
//
// They live ONLY in this browser's localStorage and are attached to every
// /api request as X-Jira-* headers; the app's own Express server uses them
// to proxy Jira calls and never stores them. Nothing is committed to the
// repo and no server-side .env is required.
// ---------------------------------------------------------------------------

const LS_KEY = 'jiraBoardTracker.credentials.v1';

// Exported so the smoke test can pre-seed the same storage key.
export { LS_KEY };

// Module-level mirror so we read localStorage once and can write instantly.
let cachedCreds; // undefined = not loaded yet, null = none saved

function load() {
  if (cachedCreds !== undefined) return cachedCreds;
  try {
    const raw = localStorage.getItem(LS_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    cachedCreds =
      parsed && parsed.baseUrl && parsed.email && parsed.token ? parsed : null;
  } catch {
    cachedCreds = null;
  }
  return cachedCreds;
}

export function getCredentials() {
  return load();
}

export function hasCredentials() {
  return Boolean(load());
}

/** Normalize + persist. Returns the stored credentials. */
export function setCredentials({ baseUrl, email, token }) {
  cachedCreds = {
    baseUrl: String(baseUrl || '').trim().replace(/\/+$/, ''),
    email: String(email || '').trim(),
    token: String(token || '').trim(),
  };
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(cachedCreds));
  } catch {
    /* e.g. private browsing — headers still work for this session */
  }
  return cachedCreds;
}

export function clearCredentials() {
  cachedCreds = null;
  try {
    localStorage.removeItem(LS_KEY);
  } catch {
    /* ignore */
  }
}

/** Headers attached to every /api request when credentials are present. */
export function credsHeaders() {
  const c = load();
  if (!c) return {};
  return {
    'X-Jira-Base-Url': c.baseUrl,
    'X-Jira-Email': c.email,
    'X-Jira-Api-Token': c.token,
  };
}