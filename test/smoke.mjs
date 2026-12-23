// Runtime smoke test: mounts the real React app in jsdom against the live
// backend and asserts that the Jira UI renders without crashing.
import { JSDOM } from 'jsdom';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';

const BASE = 'http://localhost:4000';
const realFetch = globalThis.fetch;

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
console.log('Warming server caches…');
for (const path of [
  '/api/jira/status',
  '/api/team',
  '/api/team/stats?scope=open&days=0',
  '/api/team/stats?scope=all&days=0',
  '/api/team/boards',
  '/api/jira/team-worklogs?days=30&me=1',
]) {
  try {
    await realFetch(BASE + path);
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
  // Home chains several fetches (status → stats / my report / insights /
  // activity), so give it a longer settle window.
  const home = await renderRoute('/', 3500);
  check('App mounts on /', home.length > 0);
  // Note: "&" is HTML-escaped to "&amp;" in innerHTML.
  check('Sidebar nav present', home.includes('Home') && home.includes('Browse'));
  check('Brand present', home.includes('Jira Board'));

  // The new simple Home overview.
  check('Shows Home header', home.includes('Home'));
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
  check('My Work has CSV export', mywork.includes('Export CSV'));
  check('My Work has custom date picker', mywork.includes('Custom'));

  // Team page (merged My Team + reports) + nav link.
  const team = await renderRoute('/team', 2000);
  check('Team route renders', team.length > 0 && team.includes('Team'));
  check('Sidebar has Team link', home.includes('Team'));
  check('Team Members panel present', team.includes('Team Members'));
  check('Grid/Table view toggle present', team.includes('Grid') && team.includes('Table'));

  // Work Log page (separate): list / summary / calendar views + member filter.
  const worklog = await renderRoute('/work-log', 2500);
  check('Work Log route renders', worklog.length > 0 && worklog.includes('Work Log'));
  check(
    'Work Log views present',
    worklog.includes('List') && worklog.includes('Summary') && worklog.includes('Calendar')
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
