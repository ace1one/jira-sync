import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import * as db from './db.js';
import * as jira from './jira.js';
import { credsMiddleware } from './requestCreds.js';
import { teamMiddleware, getTeam } from './requestTeam.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json());
// Capture per-request Jira credentials (X-Jira-* headers from the browser's
// localStorage) into AsyncLocalStorage. Falls back to .env when absent.
app.use(credsMiddleware);
// Capture the requesting visitor's team (X-Team-Members header, base64 JSON
// from the browser's localStorage). The server stores no team of its own.
app.use(teamMiddleware);

// ---- Helpers ----
const ok = (res, data, status = 200) => res.status(status).json(data);
const bad = (res, message, status = 400) => res.status(status).json({ error: message });

// Parse + validate an optional custom date range from query params.
// from/to are inclusive "YYYY-MM-DD" dates; days is the relative cutoff.
// Throws a 400-carrying Error on malformed dates (handled by the error below).
function parseRangeQuery(q = {}) {
  const from = q.from ? String(q.from) : '';
  const to = q.to ? String(q.to) : '';
  for (const [name, value] of [['from', from], ['to', to]]) {
    if (value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const err = new Error(`Invalid ${name} date "${value}" — expected YYYY-MM-DD`);
      err.statusCode = 400;
      throw err;
    }
  }
  return { days: q.days, from, to };
}

// ---- Health ----
app.get('/api/health', (_req, res) => ok(res, { status: 'ok', time: new Date().toISOString() }));

// ---- Teammates ----
app.get('/api/teammates', (_req, res) => ok(res, db.listTeammates()));

app.post('/api/teammates', (req, res) => {
  const { name } = req.body || {};
  if (!name || !String(name).trim()) return bad(res, 'Name is required');
  ok(res, db.createTeammate(req.body), 201);
});

app.get('/api/teammates/:id', (req, res) => {
  const tm = db.getTeammate(req.params.id);
  if (!tm) return bad(res, 'Teammate not found', 404);
  ok(res, tm);
});

app.put('/api/teammates/:id', (req, res) => {
  const tm = db.updateTeammate(req.params.id, req.body || {});
  if (!tm) return bad(res, 'Teammate not found', 404);
  ok(res, tm);
});

app.delete('/api/teammates/:id', (req, res) => {
  const deleted = db.deleteTeammate(req.params.id);
  if (!deleted) return bad(res, 'Teammate not found', 404);
  ok(res, { deleted: true });
});

// ---- Boards ----
app.get('/api/boards', (req, res) => {
  ok(res, db.listBoards({ teammateId: req.query.teammateId }));
});

app.post('/api/boards', (req, res) => {
  const { name } = req.body || {};
  if (!name || !String(name).trim()) return bad(res, 'Board name is required');
  ok(res, db.createBoard(req.body), 201);
});

app.put('/api/boards/:id', (req, res) => {
  const board = db.updateBoard(req.params.id, req.body || {});
  if (!board) return bad(res, 'Board not found', 404);
  ok(res, board);
});

app.delete('/api/boards/:id', (req, res) => {
  const deleted = db.deleteBoard(req.params.id);
  if (!deleted) return bad(res, 'Board not found', 404);
  ok(res, { deleted: true });
});

// ---- Tasks & Bugs ----
app.get('/api/tasks', (req, res) => {
  ok(
    res,
    db.listTasks({
      teammateId: req.query.teammateId,
      boardId: req.query.boardId,
      type: req.query.type,
      status: req.query.status,
      priority: req.query.priority,
      search: req.query.search,
    })
  );
});

app.post('/api/tasks', (req, res) => {
  const { title } = req.body || {};
  if (!title || !String(title).trim()) return bad(res, 'Title is required');
  ok(res, db.createTask(req.body), 201);
});

app.put('/api/tasks/:id', (req, res) => {
  const task = db.updateTask(req.params.id, req.body || {});
  if (!task) return bad(res, 'Task not found', 404);
  ok(res, task);
});

app.patch('/api/tasks/:id/status', (req, res) => {
  const { status } = req.body || {};
  const task = db.updateTask(req.params.id, { status });
  if (!task) return bad(res, 'Task not found', 404);
  ok(res, task);
});

app.delete('/api/tasks/:id', (req, res) => {
  const deleted = db.deleteTask(req.params.id);
  if (!deleted) return bad(res, 'Task not found', 404);
  ok(res, { deleted: true });
});

// ---- Stats ----
app.get('/api/stats', (_req, res) => ok(res, db.getStats()));

// ============================================================================
// JIRA integration (read-only)
// ============================================================================

// Connection / configuration status (safe — never returns the token).
app.get('/api/jira/config', (_req, res) => {
  ok(res, {
    ...jira.configStatus(),
    // Attempt a lightweight auth check so the UI knows if the token works.
  });
});

app.get('/api/jira/status', async (_req, res) => {
  if (!jira.isConfigured()) {
    return ok(res, { configured: false, connected: false, reason: 'not_configured' });
  }
  try {
    const me = await jira.getMyself();
    ok(res, {
      configured: true,
      connected: true,
      user: {
        accountId: me.accountId,
        name: me.displayName,
        email: me.emailAddress,
        avatarUrl: me.links?.avatar64?.href || null,
      },
    });
  } catch (err) {
    ok(res, {
      configured: true,
      connected: false,
      reason: 'auth_failed',
      message: err.message,
    });
  }
});

app.get('/api/jira/me', async (_req, res) => {
  try {
    const me = await jira.getMyself();
    ok(res, {
      accountId: me.accountId,
      name: me.displayName,
      email: me.emailAddress,
      active: me.active,
      avatarUrl: me.links?.avatar64?.href || null,
    });
  } catch (err) {
    bad(res, err.message, err.statusCode || 500);
  }
});

app.get('/api/jira/boards', async (_req, res) => {
  try {
    ok(res, await jira.getBoardsList());
  } catch (err) {
    bad(res, err.message, err.statusCode || 500);
  }
});

// Board id can be the internal "jira_board_123" or the raw numeric id.
function toJiraBoardId(id) {
  return String(id).replace(/^jira_board_/, '');
}

app.get('/api/jira/boards/:id/issues', async (req, res) => {
  try {
    const boardId = toJiraBoardId(req.params.id);
    const scope = req.query.scope === 'all' ? 'all' : 'open';
    const raw = await jira.getBoardIssues(boardId, scope);
    ok(res, raw.map((i) => jira.normalizeIssue(i, `jira_board_${boardId}`)));
  } catch (err) {
    bad(res, err.message, err.statusCode || 500);
  }
});

// Compact dashboard payload: boards (with counts) + per-teammate + totals.
// scope: 'open' (default, active issues only, fast) or 'all' (every issue).
app.get('/api/jira/summary', async (req, res) => {
  try {
    const scope = req.query.scope === 'all' ? 'all' : 'open';
    ok(res, await jira.getSummary(scope));
  } catch (err) {
    bad(res, err.message, err.statusCode || 500);
  }
});

// Full dataset (includes raw issues). Heavier; kept for compatibility.
app.get('/api/jira/dataset', async (req, res) => {
  try {
    const includeIssues = req.query.noIssues !== '1';
    const scope = req.query.scope === 'all' ? 'all' : 'open';
    const data = await jira.getDataset({ includeIssues, scope });
    ok(res, data);
  } catch (err) {
    bad(res, err.message, err.statusCode || 500);
  }
});

app.get('/api/jira/stats', async (req, res) => {
  try {
    const scope = req.query.scope === 'all' ? 'all' : 'open';
    const summary = await jira.getSummary(scope);
    ok(res, { byTeammate: summary.byTeammate, totals: summary.totals });
  } catch (err) {
    bad(res, err.message, err.statusCode || 500);
  }
});

// Free-text / JQL issue search.
app.get('/api/jira/search', async (req, res) => {
  try {
    const { q, jql } = req.query;
    let finalJql = jql;
    if (!finalJql && q) {
      finalJql = `summary ~ "${String(q).replace(/"/g, '\\"')}" OR description ~ "${String(q).replace(/"/g, '\\"')}"`;
    }
    if (!finalJql) finalJql = 'ORDER BY updated DESC';
    const raw = await jira.searchIssues(finalJql);
    ok(res, raw.map((i) => jira.normalizeIssue(i)));
  } catch (err) {
    bad(res, err.message, err.statusCode || 500);
  }
});

// Force-refresh the cache.
app.post('/api/jira/refresh', async (_req, res) => {
  jira.clearCache();
  try {
    const data = await jira.getDataset();
    ok(res, { refreshed: true, totals: data.totals });
  } catch (err) {
    bad(res, err.message, err.statusCode || 500);
  }
});

// Per-user report: all issues assigned to a given accountId.
// Optional date range: days=N (last N days) or custom from/to (YYYY-MM-DD,
// inclusive). Custom from/to take precedence over days.
app.get('/api/jira/user/issues', async (req, res) => {
  try {
    const { accountId } = req.query;
    if (!accountId) return bad(res, 'accountId is required');
    const scope = req.query.scope === 'all' ? 'all' : 'open';
    const range = parseRangeQuery(req.query);
    ok(res, await jira.getUserIssues(accountId, scope, range));
  } catch (err) {
    bad(res, err.message, err.statusCode || 500);
  }
});

// My Report: the SAME report for the logged-in Jira user (the person whose
// credentials are configured in the app settings) — stats + full issue list.
app.get('/api/jira/my-report', async (req, res) => {
  try {
    const range = parseRangeQuery(req.query);
    const scope = req.query.scope === 'all' ? 'all' : 'open';
    const me = await jira.getMyself();
    const issues = await jira.getUserIssues(me.accountId, scope, range);
    ok(res, {
      user: {
        accountId: me.accountId,
        name: me.displayName,
        email: me.emailAddress || null,
        avatarUrl: me.links?.avatar64?.href || null,
      },
      scope,
      stats: jira.computeIssueStats(issues),
      issues,
    });
  } catch (err) {
    bad(res, err.message, err.statusCode || 500);
  }
});

// Activity log: issues updated in the last N days.
// Supports days=N or a custom from/to range (defaults to the last 7 days).
app.get('/api/jira/activity', async (req, res) => {
  try {
    const range = parseRangeQuery(req.query);
    ok(res, await jira.getActivity(range));
  } catch (err) {
    bad(res, err.message, err.statusCode || 500);
  }
});

// Home-page insights for the team (+ the logged-in user): recently completed
// work (declined excluded), plus overdue and due-soon open issues.
app.get('/api/jira/team-insights', async (req, res) => {
  try {
    ok(
      res,
      await jira.getTeamInsights(getTeam(), {
        includeMe: true,
        completedDays: Math.min(90, Math.max(1, parseInt(req.query.completedDays, 10) || 14)),
        dueSoonDays: Math.min(60, Math.max(1, parseInt(req.query.dueSoonDays, 10) || 7)),
      })
    );
  } catch (err) {
    bad(res, err.message, err.statusCode || 500);
  }
});

// Search Jira users (for adding team members).
app.get('/api/jira/users/search', async (req, res) => {
  try {
    ok(res, await jira.searchUsers(req.query.q || ''));
  } catch (err) {
    bad(res, err.message, err.statusCode || 500);
  }
});

// Team work logs: time entries on team tickets (who logged what, where, when,
// with comments). Defaults to the last 30 days; supports days=N or a custom
// from/to range (YYYY-MM-DD, inclusive). me=1 includes the logged-in user.
app.get('/api/jira/team-worklogs', async (req, res) => {
  try {
    const range = parseRangeQuery(req.query);
    const limit = Math.min(1000, Math.max(10, parseInt(req.query.limit, 10) || 400));
    ok(
      res,
      await jira.getTeamWorklogs(getTeam(), range, {
        includeMe: req.query.me === '1',
        maxEntries: limit,
      })
    );
  } catch (err) {
    bad(res, err.message, err.statusCode || 500);
  }
});

// ============================================================================
// MY TEAM (per-browser — stored in each visitor's localStorage)
// ============================================================================

// LEGACY one-time migration: browsers that used the app before the team moved
// to localStorage fetch this once and adopt the result. The server no longer
// keeps a team; on deployments this file does not exist → empty list.
const LEGACY_TEAM_FILE = path.join(__dirname, 'data', 'team.json');
app.get('/api/team', (_req, res) => {
  let list = [];
  try {
    const parsed = JSON.parse(fs.readFileSync(LEGACY_TEAM_FILE, 'utf8'));
    if (Array.isArray(parsed)) list = parsed;
  } catch {
    /* no legacy file — empty team */
  }
  ok(res, list);
});

// Per-member stats across all projects (assignee-based — same source as the
// personal report modal). scope=all includes done/ready-for-test bugs.
// Optional date range: days=N (last N days) or custom from/to (YYYY-MM-DD,
// inclusive). Custom from/to take precedence over days.
// me=1: also include the logged-in Jira user as the first member (the client
// badges that row "you").
app.get('/api/team/stats', async (req, res) => {
  try {
    const scope = req.query.scope === 'open' ? 'open' : 'all';
    const range = parseRangeQuery(req.query);
    const includeMe = req.query.me === '1';
    ok(res, await jira.getTeamStats(getTeam(), scope, range, { includeMe }));
  } catch (err) {
    bad(res, err.message, err.statusCode || 500);
  }
});

// Boards where team members have open work ("my assigned boards").
// me=1: also include the logged-in user's open work.
app.get('/api/team/boards', async (req, res) => {
  try {
    ok(res, await jira.getTeamBoards(getTeam(), { includeMe: req.query.me === '1' }));
  } catch (err) {
    bad(res, err.message, err.statusCode || 500);
  }
});

// ---- Serve built frontend (production) ----
const clientDist = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(clientDist)) {
  // Never let browsers hold onto a stale index.html after a rebuild —
  // revalidate every time (assets are hashed, so they cache forever).
  app.use((req, res, next) => {
    if (req.method === 'GET' && (req.path === '/' || req.path.endsWith('.html'))) {
      res.setHeader('Cache-Control', 'no-cache');
    }
    next();
  });
  app.use(express.static(clientDist));
  app.get(/^(?!\/api).*/, (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

// ---- Error handler ----
app.use((err, _req, res, _next) => {
  console.error(err);
  bad(res, 'Internal server error', 500);
});

app.listen(PORT, () => {
  console.log(`✅ API server running at http://localhost:${PORT}`);
});
