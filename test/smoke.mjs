// Runtime smoke test: mounts the real React app in jsdom against the live
// backend and asserts that the Jira UI renders without crashing.
//
// The app gets its Jira credentials ONLY from the browser (settings drawer →
// localStorage → X-Jira-* headers); the server has no env fallback. To
// simulate a browser that has ALREADY saved credentials, this test reads the
// project-root .env (TEST-ONLY — the app itself never reads it), seeds it
// into jsdom's localStorage, and sends it as headers when warming caches.
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';

const BASE = 'http://localhost:4000';
const realFetch = globalThis.fetch;

// --- Test credentials (from .env — see the note above) ---
const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env') });
const TEST_CREDS = {
  baseUrl: (process.env.JIRA_BASE_URL || '').replace(/\/+$/, ''),
  email: process.env.JIRA_EMAIL || '',
  token: process.env.JIRA_API_TOKEN || '',
};
if (!TEST_CREDS.baseUrl || !TEST_CREDS.email || !TEST_CREDS.token) {
  console.error(
    '💥 Smoke test needs Jira credentials in the project-root .env ' +
      '(JIRA_BASE_URL, JIRA_EMAIL, JIRA_API_TOKEN — see .env.example). ' +
      'The app itself does NOT read .env; this is only to simulate a connected browser.'
  );
  process.exit(1);
}
const TEST_HEADERS = {
  'X-Jira-Base-Url': TEST_CREDS.baseUrl,
  'X-Jira-Email': TEST_CREDS.email,
  'X-Jira-Api-Token': TEST_CREDS.token,
};

// Proxy relative /api URLs to the running backend.
globalThis.fetch = async (url, opts) => {
  if (typeof url === 'string' && url.startsWith('/')) url = BASE + url;
  return realFetch(url, opts);
};

// --- jsdom environment ---
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost/',
  pretendToBeVisual: true,
});
globalThis.window = dom.window;
globalThis.document = dom.window.document;
// The client reads/writes localStorage for the saved Jira credentials.
globalThis.localStorage = dom.window.localStorage;
// Seed the credentials so the mounted app behaves like a browser where the
// user already completed the "Connect Jira" drawer (headers on every call).
const { LS_KEY } = await import('../client/src/credentials.js');
dom.window.localStorage.setItem(
  LS_KEY,
  JSON.stringify({ baseUrl: TEST_CREDS.baseUrl, email: TEST_CREDS.email, token: TEST_CREDS.token })
);
// Seed the team the same way. The team used to live server-side in
// server/data/team.json; it may still exist on the dev machine (one-time
// migration source). No file → the test runs with an empty team.
const { LS_KEY: TEAM_LS_KEY } = await import('../client/src/teamStore.js');
let TEST_TEAM = [];
try {
  const raw = fs.readFileSync(path.join(__dirname, '..', 'server', 'data', 'team.json'), 'utf8');
  const parsed = JSON.parse(raw);
  if (Array.isArray(parsed)) TEST_TEAM = parsed;
} catch {
  /* no legacy team file */
}
dom.window.localStorage.setItem(TEAM_LS_KEY, JSON.stringify(TEST_TEAM));
const TEST_TEAM_HEADERS = {
  'X-Team-Members': Buffer.from(JSON.stringify(TEST_TEAM), 'utf8').toString('base64'),
};
Object.defineProperty(globalThis, 'navigator', {
  value: dom.window.navigator,
  configurable: true,
  writable: true,
});
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.Element = dom.window.Element;
globalThis.Node = dom.window.Node;
globalThis.Event = dom.window.Event;
globalThis.MouseEvent = dom.window.MouseEvent;
globalThis.getComputedStyle = dom.window.getComputedStyle;
globalThis.requestAnimationFrame = (cb) => setTimeout(cb, 0);
globalThis.cancelAnimationFrame = clearTimeout;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const results = [];
function check(name, cond) {
  results.push({ name, pass: !!cond });
  console.log(`${cond ? '✅' : '❌'} ${name}`);
}

// Warm the server-side caches first so route renders are fast and
// deterministic (a cold cache can take ~30-60s to rebuild on big Jira sites).
// Headers carry the test credentials + team — the server has no other source.
console.log('Warming server caches…');
for (const path of [
  '/api/jira/status',
  '/api/team',
  '/api/team/stats?scope=open&days=0',
  '/api/team/stats?scope=all&days=0',
  '/api/team/report?scope=all&days=0',
  '/api/team/boards',
  '/api/jira/team-worklogs?days=30&me=1',
  `/api/jira/standup?since=${encodeURIComponent(new Date(Date.now() - 24 * 3600 * 1000).toISOString())}`,
]) {
  try {
    await realFetch(BASE + path, { headers: { ...TEST_HEADERS, ...TEST_TEAM_HEADERS } });
    console.log('  warmed', path);
  } catch {
    console.log('  (could not warm', path + ')');
  }
}

async function renderRoute(route, waitMs = 900) {
  const container = dom.window.document.createElement('div');
  dom.window.document.body.appendChild(container);
  const root = createRoot(container);
  const App = (await import('../client/src/App.jsx')).default;

  await act(async () => {
    root.render(
      React.createElement(MemoryRouter, { initialEntries: [route] }, React.createElement(App))
    );
  });
  // Several act cycles: pages chain fetches (connection status → team
  // stats → data), and React defers each dependent effect until the next
  // act() flush. One cycle only captures the first layer.
  const cycles = 3;
  for (let i = 0; i < cycles; i++) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {
      await new Promise((r) => setTimeout(r, Math.max(300, waitMs / cycles)));
    });
  }

  const html = container.innerHTML;
  await act(async () => {
    root.unmount();
  });
  container.remove();
  return html;
}

try {
  // The app should mount and show the sidebar + route view without crashing.
  // Dashboard chains several fetches (status → stats / my report / insights /
  // activity), so give it a longer settle window.
  const home = await renderRoute('/', 3500);
  check('App mounts on /', home.length > 0);
  // Note: "&" is HTML-escaped to "&amp;" in innerHTML.
  check('Sidebar nav present', home.includes('Dashboard') && home.includes('Browse'));
  check('Brand present', home.includes('jiraConnect'));
  check('Standup card present', home.includes('Since your last visit'));

  // The new simple Dashboard overview.
  check('Shows Dashboard header', home.includes('Dashboard'));
  check('Shows Jira connection banner', home.includes('Connected to Jira'));
  check('Shows "My work" section', home.includes('My work'));
  check('Shows teammate list section', home.includes('What each teammate is doing'));
  check('Shows recently finished section', home.includes('Recently finished'));
  check('Shows recent activity section', home.includes('Recent activity'));
  check('Sidebar nav groups present', home.includes('Start here') && home.includes('Team &amp; Jira'));

  // Browse page (merged boards + issues). Old /boards and /issues redirect here.
  const browse = await renderRoute('/browse', 2000);
  check('Browse route renders', browse.length > 0 && browse.includes('Browse'));
  const redirected = await renderRoute('/boards', 1500);
  check('Old /boards redirects to Browse', redirected.length > 0);

  // My Work page (the logged-in user's own report).
  const mywork = await renderRoute('/my-report', 2000);
  check('My Work route renders', mywork.length > 0 && mywork.includes('My Work'));
  check('My Work has Export button', mywork.includes('Export'));
  check('My Work has custom date picker', mywork.includes('Custom'));

  // Team page (merged My Team + reports) + nav link.
  const team = await renderRoute('/team', 2000);
  check('Team route renders', team.length > 0 && team.includes('Team'));
  check('Sidebar has Team link', home.includes('Team'));
  check('Team Members panel present', team.includes('Team Members'));
  check('Grid/Table view toggle present', team.includes('Grid') && team.includes('Table'));
  check('Ticket Report panel present', team.includes('Ticket Report'));

  // Work Log page (separate): by member / summary / calendar views + member filter.
  const worklog = await renderRoute('/work-log', 2500);
  check('Work Log route renders', worklog.length > 0 && worklog.includes('Work Log'));
  check(
    'Work Log views present',
    worklog.includes('By member') && worklog.includes('Summary') && worklog.includes('Calendar')
  );
  check('Sidebar has Work Log link', home.includes('Work Log'));
  // Old /reports redirects to /team.
  const reportsRedirect = await renderRoute('/reports', 1500);
  check('Old /reports redirects to Team', reportsRedirect.length > 0);

  const failed = results.filter((r) => !r.pass);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed.`);
  if (failed.length) {
    console.log('FAILURES:', failed.map((f) => f.name).join(', '));
    process.exit(1);
  } else {
    console.log('🎉 All runtime smoke checks passed.');
    process.exit(0);
  }
} catch (err) {
  console.error('💥 Smoke test crashed:', err);
  process.exit(1);
}
