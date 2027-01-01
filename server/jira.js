import { getCredentials, isConfigured, credsFingerprint } from './requestCreds.js';

// ---------------------------------------------------------------------------
// Jira Cloud REST client + normalizers.
// Credentials come ONLY from the request (X-Jira-* headers sent by the
// browser's settings drawer, stored in localStorage) — see requestCreds.js.
// The server never reads them from the environment and never stores them on
// disk. No headers → "not configured" → the app shows the connect drawer.
// ---------------------------------------------------------------------------

export { isConfigured };

export function configStatus() {
  const c = getCredentials();
  return {
    configured: Boolean(c),
    // 'request' = entered in the app (localStorage), 'env' = server .env fallback
    source: c?.source || null,
    baseUrl: c?.baseUrl || null,
    hasEmail: Boolean(c?.email),
    hasToken: Boolean(c?.token),
  };
}

function authHeader(creds) {
  const raw = `${creds.email}:${creds.token}`;
  return `Basic ${Buffer.from(raw, 'utf8').toString('base64')}`;
}

// --- Simple in-memory cache with TTL ---------------------------------------
// Keys are automatically prefixed with a credentials fingerprint so different
// Jira accounts on a shared deployment never see each other's cached data.
const cache = new Map();
const inflight = new Map(); // key -> promise (request coalescing)
const DEFAULT_TTL = 60 * 1000; // 60s

async function cached(key, fn, ttl = DEFAULT_TTL) {
  const fullKey = `${credsFingerprint()}:${key}`;
  const now = Date.now();
  const hit = cache.get(fullKey);
  if (hit && hit.expires > now) return hit.value;
  // Coalesce concurrent cold requests for the same key into one fetch.
  if (inflight.has(fullKey)) return inflight.get(fullKey);
  const p = fn().then(
    (value) => {
      cache.set(fullKey, { value, expires: Date.now() + ttl });
      inflight.delete(fullKey);
      return value;
    },
    (err) => {
      inflight.delete(fullKey);
      throw err;
    }
  );
  inflight.set(fullKey, p);
  return p;
}

export function clearCache() {
  cache.clear();
  inflight.clear();
}

// --- Core request ----------------------------------------------------------
export async function jiraFetch(path, { query = {}, method = 'GET', body } = {}) {
  const creds = getCredentials();
  if (!creds) {
    const err = new Error(
      'Jira is not configured. Open the settings (gear icon / "Connect Jira") and enter your Jira site URL, email, and API token.'
    );
    err.statusCode = 503;
    throw err;
  }
  const url = new URL(`${creds.baseUrl}${path}`);
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  }

  const res = await fetch(url, {
    method,
    headers: {
      Authorization: authHeader(creds),
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (res.status === 401 || res.status === 403) {
    const err = new Error(
      res.status === 401
        ? 'Jira authentication failed. Check your email and API token.'
        : 'Your Jira account does not have permission for this resource.'
    );
    err.statusCode = res.status;
    throw err;
  }
  if (!res.ok) {
    let detail = '';
    try {
      const data = await res.json();
      detail = data?.errorMessages?.join(', ') || data?.message || '';
    } catch {
      /* ignore */
    }
    const err = new Error(`Jira API error ${res.status}${detail ? `: ${detail}` : ''}`);
    err.statusCode = res.status;
    throw err;
  }
  if (res.status === 204) return null;
  return res.json();
}

// --- Normalizers ------------------------------------------------------------

// Map any Jira status to one of our buckets using its status category.
// Terminal-but-NOT-completed statuses (Declined / Rejected / Cancelled /
// Won't Fix) get their own 'declined' bucket: many Jira workflows put them in
// the "done" status category, but they are not completed work and must not
// inflate the "Done" counts.
const DECLINED_NAME_RE = /(declin|reject|cancel|wontfix|won'?t ?fix|wont ?do|won'?t ?do)/;

// "Blocked" work is stuck, not merely queued — many Jira workflows leave the
// Blocked status in the "new"/To Do category, which would otherwise hide it
// inside the plain To Do count. Give it its own bucket so reports can call it
// out. Matched by name (Blocked / Blocking / Block); "Unblocked" is excluded.
const BLOCKED_NAME_RE = /^\s*block(ed|ing)?\b/;

export function bucketStatus(status) {
  const name = (status?.name || '').toLowerCase();
  if (DECLINED_NAME_RE.test(name)) return 'declined';
  if (BLOCKED_NAME_RE.test(name)) return 'blocked';
  const category = status?.statusCategory?.key;
  if (category === 'done') return 'done';
  if (category === 'indeterminate') return 'in_progress';
  if (category === 'new') return 'todo';
  // Fallback by name heuristics if category is missing.
  if (name.includes('done') || name.includes('closed') || name.includes('resolved') || name.includes('completed')) return 'done';
  if (name.includes('progress') || name.includes('review') || name.includes('testing') || name.includes(' qa')) return 'in_progress';
  return 'todo';
}

export function mapType(issueType) {
  const name = (issueType?.name || '').toLowerCase();
  if (name === 'bug' || name === 'defect') return 'bug';
  return 'task';
}

export function mapPriority(priority) {
  const name = (priority?.name || '').toLowerCase();
  if (name.includes('highest') || name.includes('blocker') || name.includes('urgent')) return 'urgent';
  if (name.includes('high') || name.includes('major')) return 'high';
  if (name.includes('low') || name.includes('trivial') || name.includes('minor')) return 'low';
  return 'medium';
}

export function normalizeIssue(issue, boardId = null) {
  const f = issue.fields || {};
  const creds = getCredentials();
  const assignee = f.assignee
    ? {
        id: f.assignee.accountId,
        name: f.assignee.displayName,
        email: f.assignee.emailAddress || null,
        active: f.assignee.active,
      }
    : null;
  return {
    id: issue.id,
    key: issue.key,
    title: f.summary || '(no summary)',
    type: mapType(f.issuetype),
    issueTypeName: f.issuetype?.name || null,
    status: bucketStatus(f.status),
    statusName: f.status?.name || null,
    priority: mapPriority(f.priority),
    priorityName: f.priority?.name || null,
    teammateId: assignee ? assignee.id : null,
    assignee,
    boardId,
    projectKey: f.project?.key || null,
    projectName: f.project?.name || null,
    dueDate: f.duedate || null,
    created: f.created || null,
    updated: f.updated || null,
    resolved: f.resolutiondate || null,
    url: creds ? `${creds.baseUrl}/browse/${issue.key}` : null,
    labels: f.labels || [],
    timeSpentSeconds: f.timespent ?? f.timetracking?.timeSpentSeconds ?? 0,
    timeEstimateSeconds: f.timeoriginalestimate ?? f.timetracking?.originalEstimateSeconds ?? 0,
  };
}

export function normalizeBoard(board) {
  const creds = getCredentials();
  return {
    id: `jira_board_${board.id}`,
    jiraId: board.id,
    name: board.name,
    type: board.type, // e.g. 'scrum', 'kanban'
    projectKey: board.projectKey || null,
    projectName: null,
    projectType: board.projectType || null,
    projectTypeKey: board.projectTypeKey || null,
    avatarURL: board.avatarURIAbsolute || null,
    url: creds ? `${creds.baseUrl}/jira/projects` : null,
  };
}

export function normalizeUser(user) {
  return {
    id: user.accountId,
    name: user.displayName,
    email: user.emailAddress || null,
    active: user.active !== false,
    timeZone: user.timeZone || null,
    avatarUrl: user.avatarUri || user.links?.avatar64?.href || null,
    accountType: user.accountType || null,
  };
}

// --- Paginated helpers ------------------------------------------------------

async function paginate(path, { query = {}, listKey = 'values', maxPages = 20 } = {}) {
  const out = [];
  let startAt = 0;
  const maxResults = 100;
  for (let page = 0; page < maxPages; page++) {
    const data = await jiraFetch(path, { query: { ...query, startAt, maxResults } });
    const list = data?.[listKey] ?? [];
    out.push(...list);
    const total = data?.total ?? out.length;
    startAt += maxResults;
    if (list.length === 0 || startAt >= total || data?.isLast) break;
  }
  return out;
}

// --- Date range helpers ------------------------------------------------------

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

// Jira's documented JQL date literal format is "YYYY/MM/dd".
function toJqlDate(iso) {
  return iso.replaceAll('-', '/');
}

// "2026-12-22" -> "2026-12-23" (used so `updated < nextDay` includes the
// whole end day).
function nextDayIso(iso) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Normalize a date range coming from query params or an options object.
 * Accepts { days, from, to } where from/to are inclusive "YYYY-MM-DD" dates
 * and days is a relative "last N days" cutoff. Custom from/to win over days;
 * invalid/missing values fall back safely.
 */
export function normalizeRange({ days, from, to } = {}) {
  const d = Math.min(365, Math.max(0, parseInt(days, 10) || 0));
  let f = ISO_DATE.test(String(from || '')) ? String(from) : '';
  let t = ISO_DATE.test(String(to || '')) ? String(to) : '';
  if (f && t && f > t) [f, t] = [t, f]; // tolerate reversed ranges
  return { days: f || t ? 0 : d, from: f, to: t };
}

/**
 * JQL condition fragment limiting issues to those updated inside the range.
 * Returns '' when there is no limit.
 */
export function updatedRangeClause({ days = 0, from = '', to = '' } = {}) {
  const parts = [];
  if (from) parts.push(`updated >= "${toJqlDate(from)}"`);
  if (to) parts.push(`updated < "${toJqlDate(nextDayIso(to))}"`);
  if (!from && !to && days > 0) parts.push(`updated >= -${days}d`);
  return parts.join(' AND ');
}

// --- Public API -------------------------------------------------------------

export async function getMyself() {
  return cached('myself', () => jiraFetch('/rest/api/3/myself'), 5 * 60 * 1000);
}

export async function getBoards() {
  return cached('boards', () => paginate('/rest/agile/1.0/board'), 2 * 60 * 1000);
}

// Normalized boards only (no issue fetching) — fast, for board lists/dropdowns.
export async function getBoardsList() {
  const boardsRaw = await getBoards();
  return boardsRaw.map(normalizeBoard);
}

const ISSUE_FIELDS = [
  'summary',
  'issuetype',
  'status',
  'priority',
  'assignee',
  'project',
  'created',
  'updated',
  'resolutiondate',
  'duedate',
  'labels',
  'timespent',
  'timeoriginalestimate',
  'timetracking',
].join(',');

// JQL used to fetch only ACTIVE (not done) issues for the "open" scope.
// This matches our status bucketing (statusCategory-based) and dramatically
// reduces the number of issues fetched on large Jira instances.
const OPEN_JQL = 'statusCategory != done ORDER BY updated DESC';

/**
 * Fetch issues for a single board.
 * @param {number|string} boardJiraId numeric Jira board id
 * @param {'open'|'all'} scope 'open' = active issues only (default, fast);
 *                             'all' = every issue (slower on big instances)
 */
export async function getBoardIssues(boardJiraId, scope = 'open') {
  const jql = scope === 'open' ? OPEN_JQL : 'ORDER BY updated DESC';
  return cached(
    `board_issues_${boardJiraId}_${scope}`,
    () =>
      paginate(`/rest/agile/1.0/board/${boardJiraId}/issue`, {
        query: { fields: ISSUE_FIELDS, jql },
        listKey: 'issues',
        maxPages: scope === 'open' ? 10 : 20,
      }),
    5 * 60 * 1000
  );
}

/**
 * Global JQL search via the new /rest/api/3/search/jql endpoint (the old
 * /rest/api/3/search was removed by Atlassian). Uses cursor pagination.
 * @param {string} jql
 * @param {{ maxPages?: number }} [opts] cap pages fetched (1 page = 100 issues)
 */
export async function searchIssues(jql, { maxPages = 20 } = {}) {
  return cached(
    `search_${jql}_${maxPages}`,
    async () => {
      const out = [];
      let nextPageToken;
      for (let page = 0; page < maxPages; page++) {
        const body = { jql, maxResults: 100, fields: ISSUE_FIELDS.split(',') };
        if (nextPageToken) body.nextPageToken = nextPageToken;
        const data = await jiraFetch('/rest/api/3/search/jql', { method: 'POST', body });
        out.push(...(data?.issues ?? []));
        if (data?.isLast || !data?.nextPageToken) break;
        nextPageToken = data.nextPageToken;
      }
      return out;
    },
    60 * 1000
  );
}

/**
 * All issues assigned to a specific user (across projects), by scope.
 * Used for the per-user report.
 * @param {number|{ days?: number, from?: string, to?: string }} [range]
 *        last N days (number) or a custom { from, to } "YYYY-MM-DD" range
 */
export async function getUserIssues(accountId, scope = 'open', range = 0) {
  const r = normalizeRange(typeof range === 'number' ? { days: range } : range);
  const statusFilter = scope === 'open' ? ' AND statusCategory != done' : '';
  const clause = updatedRangeClause(r);
  const jql = `assignee = "${accountId}"${statusFilter}${clause ? ` AND ${clause}` : ''} ORDER BY updated DESC`;
  const raw = await searchIssues(jql);
  return raw.map((i) => normalizeIssue(i));
}

// --- Work logs ---------------------------------------------------------------

/** Local (server-timezone) "YYYY-MM-DD" for a Date. */
function localDateIso(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

/**
 * Extract plain text from an Atlassian Document Format (ADF) tree — worklog
 * comments are stored as ADF in Jira Cloud.
 */
export function adfToText(node) {
  if (!node || typeof node !== 'object') return '';
  if (node.type === 'text') return node.text || '';
  if (Array.isArray(node.content)) {
    return node.content
      .map((c) => adfToText(c))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  return '';
}

/**
 * Work logs for the team: which ticket has which time entry (author, started,
 * spent seconds, comment).
 *
 * Jira's `worklogOwner` JQL is unreliable on some Cloud instances (it matches
 * nothing), so we search for issues ASSIGNED to the team that have a worklog
 * inside the date range (`worklogDate`), then fetch each issue's worklogs and
 * keep only the entries written by team members.
 *
 * @param {{ accountId: string }[]} team
 * @param {{ days?: number, from?: string, to?: string }} [range] omitted →
 *        last 30 days; explicit `days: 0` ("All time") → no date limit
 * @param {{ includeMe?: boolean, maxEntries?: number, maxIssues?: number }} [opts]
 */
export async function getTeamWorklogs(
  team,
  range = { days: 30 },
  { includeMe = false, maxEntries = 400, maxIssues = 60 } = {}
) {
  // No range given at all → default to the last 30 days (worklogs are noisy).
  // An explicit range — including { days: 0 } ("All time") — is respected, so
  // the Work Log's "All time" preset really means all time (capped by
  // maxIssues/maxEntries, with `truncated` telling the client).
  const daysGiven = range && range.days !== undefined && range.days !== null && range.days !== '';
  const rangeGiven = daysGiven || Boolean(range && (range.from || range.to));
  const eff = normalizeRange(rangeGiven ? range : { days: 30 });

  let members = team || [];
  if (includeMe) {
    try {
      const me = await getMyself();
      if (!members.some((m) => m.accountId === me.accountId)) {
        members = [{ accountId: me.accountId, name: me.displayName }, ...members];
      }
    } catch (err) {
      console.warn(`Could not prepend current user for worklogs: ${err.message}`);
    }
  }

  const ids = [...new Set(members.map((m) => m.accountId))];
  if (ids.length === 0) {
    return { range: eff, members: [], entries: [], totalSpentSeconds: 0, truncated: false };
  }

  // Resolve a relative "days" window to explicit dates so the JQL and the
  // per-entry filter below share exactly one window.
  let fromIso = eff.from;
  let toIso = eff.to;
  if (!fromIso && !toIso && eff.days > 0) {
    const d = new Date();
    d.setDate(d.getDate() - eff.days);
    fromIso = localDateIso(d);
  }

  const key = `team_worklogs_v2_${fromIso}_${toIso}_${[...ids].sort().join('|')}_${maxEntries}`;
  return cached(
    key,
    async () => {
      const creds = getCredentials();
      const idClause = ids.map((id) => `"${id}"`).join(', ');
      const wl = [];
      if (fromIso) wl.push(`worklogDate >= "${toJqlDate(fromIso)}"`);
      if (toIso) wl.push(`worklogDate < "${toJqlDate(nextDayIso(toIso))}"`);
      const jql = `worklogAuthor in (${idClause})${wl.length ? ` AND ${wl.join(' AND ')}` : ''} ORDER BY updated DESC`;
      const issues = await searchIssues(jql, { maxPages: 3 });

      const worklogQuery = { maxResults: 100 };
      if (fromIso) {
        const ms = Date.parse(`${fromIso}T00:00:00Z`);
        if (!Number.isNaN(ms)) worklogQuery.startedAfter = ms - 24 * 3600 * 1000;
      }
      if (toIso) {
        const ms = Date.parse(`${nextDayIso(toIso)}T00:00:00Z`);
        if (!Number.isNaN(ms)) worklogQuery.startedBefore = ms + 24 * 3600 * 1000;
      }

      const idSet = new Set(ids);
      const entries = [];
      let truncated = false;
      const candidates = issues.slice(0, maxIssues);
      // Fetch worklogs in small parallel batches (polite to Jira's rate limits).
      for (let i = 0; i < candidates.length && !truncated; i += 8) {
        const batch = candidates.slice(i, i + 8);
        const results = await Promise.allSettled(
          batch.map((issue) =>
            jiraFetch(`/rest/api/3/issue/${encodeURIComponent(issue.key)}/worklog`, {
              query: worklogQuery,
            })
          )
        );
        for (let b = 0; b < results.length; b++) {
          const issue = batch[b];
          const res = results[b];
          if (res.status !== 'fulfilled') {
            console.warn(`Could not fetch worklogs for ${issue.key}: ${res.reason?.message}`);
            continue;
          }
          for (const w of res.value?.worklogs ?? []) {
            if (!idSet.has(w.author?.accountId)) continue;
            const day = (w.started || '').slice(0, 10);
            if (fromIso && day && day < fromIso) continue;
            if (toIso && day && day > toIso) continue;
            entries.push({
              id: w.id,
              issueKey: issue.key,
              issueUrl: creds ? `${creds.baseUrl}/browse/${issue.key}` : null,
              issueTitle: issue.fields?.summary || '',
              issueType: issue.fields?.issuetype?.name || null,
              issueStatus: issue.fields?.status?.name || null,
              issueStatusBucket: bucketStatus(issue.fields?.status),
              // Project ("group") the ticket belongs to — used to break hours
              // down per group on the Work Log page. Falls back to the key
              // prefix (e.g. "XP-123" → "XP") when the field is missing.
              projectKey: issue.fields?.project?.key || issue.key.split('-')[0] || null,
              projectName: issue.fields?.project?.name || null,
              authorId: w.author?.accountId,
              authorName: w.author?.displayName || 'Unknown',
              started: w.started || '',
              spentSeconds: w.timeSpentSeconds || 0,
              comment: adfToText(w.comment),
            });
          }
          if (entries.length >= maxEntries) {
            truncated = true;
            break;
          }
        }
      }

      entries.sort((a, b) => (b.started || '').localeCompare(a.started || ''));
      const totalSpentSeconds = entries.reduce((a, e) => a + (e.spentSeconds || 0), 0);
      return {
        range: { days: eff.days, from: fromIso, to: toIso },
        members: members.map((m) => ({ accountId: m.accountId, name: m.name })),
        entries: entries.slice(0, maxEntries),
        totalSpentSeconds,
        truncated,
      };
    },
    2 * 60 * 1000
  );
}

/**
 * Aggregate normalized issues into stats for one person.
 * Bug stats include a per-raw-status breakdown (e.g. "Ready for Test",
 * "In Progress", "Done") so reports can show the full bug lifecycle,
 * not just open vs done.
 * @param {Array} issues normalized issues (any scope)
 */
export function computeIssueStats(issues) {
  const list = issues || [];
  const bugs = list.filter((i) => i.type === 'bug');
  const tasks = list.filter((i) => i.type !== 'bug');
  const tally = (arr) => ({
    total: arr.length,
    // "Open" = unfinished work (To Do + In Progress + Blocked). Declined/
    // Rejected/Cancelled items are terminal but NOT completed work, so they
    // are excluded from both `open` and `done` and counted separately.
    // Blocked is kept inside `open` (it is unfinished work) but also counted
    // on its own so reports can distinguish "stuck" from plain "to do".
    open: arr.filter(
      (i) => i.status === 'todo' || i.status === 'in_progress' || i.status === 'blocked'
    ).length,
    todo: arr.filter((i) => i.status === 'todo').length,
    inProgress: arr.filter((i) => i.status === 'in_progress').length,
    blocked: arr.filter((i) => i.status === 'blocked').length,
    done: arr.filter((i) => i.status === 'done').length,
    declined: arr.filter((i) => i.status === 'declined').length,
  });
  const byStatusMap = new Map();
  for (const b of bugs) {
    const name = b.statusName || b.status;
    if (!byStatusMap.has(name)) {
      byStatusMap.set(name, { name, count: 0, bucket: b.status });
    }
    byStatusMap.get(name).count++;
  }
  const byStatus = [...byStatusMap.values()].sort(
    (a, b) => b.count - a.count || a.name.localeCompare(b.name)
  );
  return { tasks: tally(tasks), bugs: { ...tally(bugs), byStatus } };
}

/**
 * Per-team-member stats across ALL projects (assignee JQL) — the same data
 * source the personal report modal uses, so the numbers on the My Team page
 * always match what you see inside a member's report.
 * @param {{ accountId: string }[]} team
 * @param {'open'|'all'} scope 'all' = every issue ever (needed for full bug
 *                            reports incl. done / ready-for-test)
 * @param {number|{ days?: number, from?: string, to?: string }} [range]
 *        last N days (number) or a custom { from, to } "YYYY-MM-DD" range
 * @param {{ includeMe?: boolean }} [opts] includeMe: also count the logged-in
 *        Jira user (the .env account) as the first member — the client badges
 *        that row "you" via `meAccountId` / `isMe`.
 */
// Shared member resolution for the team report endpoints: optionally prepend
// the logged-in Jira user (the account entered in the app's connection
// drawer) so "me"-inclusive reports count you as the first member.
async function resolveReportMembers(team, includeMe) {
  const baseMembers = team || [];
  let members = baseMembers;
  let meAccountId = null;
  if (includeMe) {
    try {
      const me = await getMyself();
      meAccountId = me.accountId;
      if (!baseMembers.some((m) => m.accountId === me.accountId)) {
        members = [
          {
            accountId: me.accountId,
            name: me.displayName,
            email: me.emailAddress || null,
            avatarUrl: me.links?.avatar64?.href || null,
          },
          ...baseMembers,
        ];
      }
    } catch (err) {
      console.warn(`Could not prepend current user for team report: ${err.message}`);
    }
  }
  return { members, meAccountId };
}

export async function getTeamStats(team, scope = 'all', range = 0, { includeMe = false } = {}) {
  const r = normalizeRange(typeof range === 'number' ? { days: range } : range);
  const { members, meAccountId } = await resolveReportMembers(team, includeMe);

  const key = `team_stats_${scope}_${r.days}_${r.from}_${r.to}_${includeMe ? 'me_' : ''}${members
    .map((m) => m.accountId)
    .sort()
    .join('|')}`;
  return cached(key, async () => {
    const list = await Promise.all(
      members.map(async (m) => {
        try {
          const issues = await getUserIssues(m.accountId, scope, r);
          return { ...m, isMe: m.accountId === meAccountId, ...computeIssueStats(issues), error: null };
        } catch (err) {
          console.warn(`Could not fetch issues for ${m.name || m.accountId}: ${err.message}`);
          return { ...m, isMe: m.accountId === meAccountId, ...computeIssueStats([]), error: err.message };
        }
      })
    );
    const totals = list.reduce(
      (acc, m) => ({
        tasks: acc.tasks + m.tasks.total,
        openTasks: acc.openTasks + m.tasks.open,
        bugs: acc.bugs + m.bugs.total,
        openBugs: acc.openBugs + m.bugs.open,
        doneBugs: acc.doneBugs + m.bugs.done,
        declinedTasks: acc.declinedTasks + m.tasks.declined,
        declinedBugs: acc.declinedBugs + m.bugs.declined,
      }),
      { tasks: 0, openTasks: 0, bugs: 0, openBugs: 0, doneBugs: 0, declinedTasks: 0, declinedBugs: 0 }
    );
    return { scope, days: r.days, from: r.from, to: r.to, members: list, totals };
  }, 5 * 60 * 1000);
}

/**
 * Grouped ticket report for the team: EVERY issue assigned to each team
 * member (tasks + bugs), grouped per member — the ticket-level view behind
 * the Team page's group-wise report table. Same scope/range semantics as
 * getTeamStats, so the numbers always line up with the Team page cards.
 * @param {{ accountId: string }[]} team
 * @param {'open'|'all'} scope 'all' = every ticket, every status (default)
 * @param {number|{ days?: number, from?: string, to?: string }} [range]
 *        last N days (number) or a custom { from, to } "YYYY-MM-DD" range
 * @param {{ includeMe?: boolean }} [opts] includeMe: also include the logged-in
 *        Jira user as the first member (badged "you" by the client).
 */
export async function getTeamIssueReport(team, scope = 'all', range = 0, { includeMe = false } = {}) {
  const r = normalizeRange(typeof range === 'number' ? { days: range } : range);
  const { members, meAccountId } = await resolveReportMembers(team, includeMe);

  const key = `team_report_${scope}_${r.days}_${r.from}_${r.to}_${includeMe ? 'me_' : ''}${members
    .map((m) => m.accountId)
    .sort()
    .join('|')}`;
  return cached(key, async () => {
    const list = await Promise.all(
      members.map(async (m) => {
        try {
          const issues = await getUserIssues(m.accountId, scope, r);
          return {
            accountId: m.accountId,
            name: m.name,
            email: m.email || null,
            avatarUrl: m.avatarUrl || null,
            isMe: m.accountId === meAccountId,
            error: null,
            stats: computeIssueStats(issues),
            issues,
          };
        } catch (err) {
          console.warn(`Could not fetch issues for ${m.name || m.accountId}: ${err.message}`);
          return {
            accountId: m.accountId,
            name: m.name,
            email: m.email || null,
            avatarUrl: m.avatarUrl || null,
            isMe: m.accountId === meAccountId,
            error: err.message,
            stats: computeIssueStats([]),
            issues: [],
          };
        }
      })
    );
    return { scope, days: r.days, from: r.from, to: r.to, members: list };
  }, 5 * 60 * 1000);
}

/**
 * Boards where at least one team member has open work — "my assigned boards".
 * Reuses the cached board summary, so it costs no extra Jira calls.
 * @param {{ accountId: string }[]} team
 * @param {{ includeMe?: boolean }} [opts] includeMe: also count the logged-in
 *        Jira user's open work when deciding which boards to show.
 */
export async function getTeamBoards(team, { includeMe = false } = {}) {
  const members = team || [];
  if (members.length === 0 && !includeMe) return [];

  let meId = null;
  if (includeMe) {
    try {
      meId = (await getMyself()).accountId;
    } catch (err) {
      console.warn(`Could not prepend current user for boards: ${err.message}`);
    }
  }

  const key = `team_boards_${includeMe ? 'me_' : ''}${[...members.map((m) => m.accountId), meId]
    .filter(Boolean)
    .sort()
    .join('|')}`;
  return cached(key, async () => {
    const summary = await getSummary('open');
    const teamIds = new Set(members.map((m) => m.accountId));
    if (meId) teamIds.add(meId);
    const byBoard = new Map();
    for (const tm of summary.byTeammate) {
      if (!teamIds.has(tm.id)) continue;
      for (const b of tm.boards || []) {
        if (!byBoard.has(b)) byBoard.set(b, new Set());
        byBoard.get(b).add(tm.id);
      }
    }
    const all = await getBoardsList();
    return all
      .filter((b) => byBoard.has(b.id))
      .map((b) => ({ ...b, teamMemberIds: [...byBoard.get(b.id)] }));
  }, 5 * 60 * 1000);
}

/**
 * Team "insights" for the Dashboard page: recently completed work, plus overdue
 * and due-soon open issues. Scoped to the team (+ optionally the logged-in
 * user via includeMe). Declined/rejected items are excluded from
 * "recentlyCompleted" — a declined task is not completed work.
 * @param {{ accountId: string }[]} team
 */
export async function getTeamInsights(
  team,
  { includeMe = false, completedDays = 14, dueSoonDays = 7, limit = 20 } = {}
) {
  const members = team || [];
  const ids = members.map((m) => m.accountId).filter(Boolean);
  if (includeMe) {
    try {
      const me = await getMyself();
      if (!ids.includes(me.accountId)) ids.push(me.accountId);
    } catch {
      /* ignore — fall back to team-only */
    }
  }
  if (ids.length === 0) {
    return { recentlyCompleted: [], completedCount: 0, overdue: [], dueSoon: [] };
  }

  const key = `team_insights_${completedDays}_${dueSoonDays}_${includeMe ? 'me_' : ''}${[...ids]
    .sort()
    .join('|')}`;
  return cached(key, async () => {
    const inClause = ids.map((id) => `"${id}"`).join(', ');

    // Resolved by the team recently (declined filtered out below).
    const completedJql = `assignee in (${inClause}) AND statusCategory = done AND resolutiondate >= -${completedDays}d ORDER BY resolutiondate DESC`;
    // Open issues that carry a due date (split overdue / due-soon below).
    const dueJql = `assignee in (${inClause}) AND due is not EMPTY AND statusCategory != done ORDER BY due ASC`;

    const [completedRaw, dueRaw] = await Promise.all([
      searchIssues(completedJql, { maxPages: 1 }).catch(() => []),
      searchIssues(dueJql, { maxPages: 1 }).catch(() => []),
    ]);

    const completed = completedRaw
      .map((i) => normalizeIssue(i))
      .filter((i) => i.status !== 'declined'); // declined ≠ completed

    // Local "today" as YYYY-MM-DD for safe date-string comparison.
    const pad = (n) => String(n).padStart(2, '0');
    const fmtLocal = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const now = new Date();
    const todayStr = fmtLocal(now);
    const soon = new Date(now);
    soon.setDate(soon.getDate() + dueSoonDays);
    const soonStr = fmtLocal(soon);

    const overdue = [];
    const dueSoon = [];
    for (const raw of dueRaw) {
      const dueStr = String(raw.fields?.duedate || '').slice(0, 10);
      if (!dueStr) continue;
      const issue = normalizeIssue(raw);
      if (dueStr < todayStr) overdue.push(issue);
      else if (dueStr <= soonStr) dueSoon.push(issue);
    }

    return {
      recentlyCompleted: completed.slice(0, limit),
      completedCount: completed.length,
      overdue: overdue.slice(0, limit),
      dueSoon: dueSoon.slice(0, limit),
    };
  }, 2 * 60 * 1000);
}

/**
 * Standup / "since last visit" — what changed for the team since `sinceIso`.
 *
 * One JQL search (issues updated on/after the DATE part of sinceIso), then an
 * exact timestamp filter buckets every touched issue into:
 *   created  — created since the last visit
 *   finished — resolved since the last visit
 *   active   — currently in progress (statusCategory in_progress) and touched
 *   other    — everything else touched (edits, comments, declined, …)
 *
 * @param {{ accountId: string }[]} team
 * @param {{ sinceIso: string, includeMe?: boolean, maxIssues?: number }} [opts]
 */
export async function getStandup(team, { sinceIso, includeMe = false, maxIssues = 80 } = {}) {
  // Guard against a missing/invalid timestamp: fall back to the last 24h.
  let sinceMs = Date.parse(sinceIso);
  if (Number.isNaN(sinceMs)) sinceMs = Date.now() - 24 * 60 * 60 * 1000;
  const since = new Date(sinceMs).toISOString();

  let members = (team || []).filter((m) => m && m.accountId);
  if (includeMe) {
    try {
      const me = await getMyself();
      if (!members.some((m) => m.accountId === me.accountId)) {
        members = [{ accountId: me.accountId, name: me.displayName }, ...members];
      }
    } catch {
      /* standup still works without "me" */
    }
  }
  const ids = [...new Set(members.map((m) => m.accountId))];
  if (ids.length === 0) {
    return {
      since,
      members: [],
      buckets: { created: [], finished: [], active: [], other: [] },
      totals: { created: 0, finished: 0, active: 0, other: 0, touched: 0 },
      truncated: false,
    };
  }

  const key = `standup_${since}_${[...ids].sort().join('|')}_${maxIssues}`;
  return cached(
    key,
    async () => {
      // Coarse date filter in JQL (date part only — exact times below).
      const sinceDate = since.slice(0, 10);
      const idClause = ids.map((id) => `"${id}"`).join(', ');
      const jql = `assignee in (${idClause}) AND updated >= "${toJqlDate(sinceDate)}" ORDER BY updated DESC`;
      const raw = await searchIssues(jql, { maxPages: 1 });
      const list = raw.slice(0, maxIssues);

      const buckets = { created: [], finished: [], active: [], other: [] };
      const counts = new Map(
        ids.map((id) => [
          id,
          {
            accountId: id,
            name: members.find((m) => m.accountId === id)?.name || 'Unknown',
            created: 0,
            finished: 0,
            active: 0,
            other: 0,
          },
        ])
      );

      for (const issue of list) {
        const f = issue.fields || {};
        const normalized = normalizeIssue(issue);
        const createdMs = Date.parse(f.created || '');
        const resolvedMs = f.resolutiondate ? Date.parse(f.resolutiondate) : Number.NaN;
        const category = f.status?.statusCategory?.key;

        let bucket;
        if (!Number.isNaN(createdMs) && createdMs >= sinceMs) bucket = 'created';
        else if (!Number.isNaN(resolvedMs) && resolvedMs >= sinceMs) bucket = 'finished';
        else if (category === 'in_progress') bucket = 'active';
        else bucket = 'other';

        buckets[bucket].push(normalized);
        const c = counts.get(normalized.teammateId);
        if (c) c[bucket]++;
      }

      const total = (m) => m.created + m.finished + m.active + m.other;
      return {
        since,
        members: [...counts.values()].sort((a, b) => total(b) - total(a)),
        buckets,
        totals: {
          created: buckets.created.length,
          finished: buckets.finished.length,
          active: buckets.active.length,
          other: buckets.other.length,
          touched: list.length,
        },
        truncated: raw.length > maxIssues,
      };
    },
    60 * 1000
  );
}

/**
 * Recent team activity: issues updated in the last `days` days (newest first).
 * Powers the "activity log" feed.
 * @param {number|{ days?: number, from?: string, to?: string }} [range]
 *        defaults to the last 7 days
 */
export async function getActivity(range = { days: 7 }, limit = 150) {
  const r = normalizeRange(typeof range === 'number' ? { days: range } : range);
  const eff = r.days > 0 || r.from || r.to ? r : { ...r, days: 7 };
  const clause = updatedRangeClause(eff) || 'updated >= -7d';
  const jql = `${clause} ORDER BY updated DESC`;
  const raw = await searchIssues(jql, { maxPages: 2 });
  return raw.slice(0, limit).map((i) => normalizeIssue(i));
}

export async function getAssignableUsers(projectKey) {
  return cached(
    `assignable_${projectKey}`,
    () => jiraFetch('/rest/api/3/user/assignable/search', { query: { project: projectKey, maxResults: 100 } }),
    5 * 60 * 1000
  );
}

function normalizeUserBasic(u) {
  return {
    accountId: u.accountId,
    name: u.displayName || 'Unknown',
    email: u.emailAddress || null,
    avatarUrl:
      u.avatarUrls?.['48x48'] ||
      u.avatarUrls?.['32x32'] ||
      u.links?.avatar64?.href ||
      null,
    active: u.active !== false,
  };
}

/**
 * Search Jira users by name/email (for adding team members).
 * Uses GET /rest/api/3/user/search?query=... (the `username` param is blocked
 * in GDPR-strict mode, but `query` works).
 */
export async function searchUsers(query) {
  const q = (query || '').trim();
  if (!q) return [];
  const raw = await cached(
    `user_search_${q.toLowerCase()}`,
    () => jiraFetch('/rest/api/3/user/search', { query: { query: q, maxResults: 12 } }),
    2 * 60 * 1000
  );
  const list = Array.isArray(raw) ? raw : raw?.users ?? [];
  return list.map(normalizeUserBasic);
}

// --- Aggregate data for the dashboard --------------------------------------

/**
 * Loads boards + issues (per scope) and computes all aggregations.
 * Internal helper shared by getSummary() and getDataset().
 */
async function loadAndAggregate(scope) {
  const boardsRaw = await getBoards();
  const boards = boardsRaw.map(normalizeBoard);

  // Fetch issues per board in parallel; a failing board yields [] (not a crash).
  const perBoard = await Promise.all(
    boards.map(async (b) => {
      try {
        const raw = await getBoardIssues(b.jiraId, scope);
        return raw.map((i) => normalizeIssue(i, b.id));
      } catch (err) {
        console.warn(`Could not fetch issues for board ${b.name}: ${err.message}`);
        return [];
      }
    })
  );
  // Deduplicate by issue key (an issue can appear on multiple boards).
  const seen = new Map();
  for (const list of perBoard) {
    for (const issue of list) {
      if (!seen.has(issue.key)) seen.set(issue.key, issue);
    }
  }
  const issues = [...seen.values()];

  // Per-board counts.
  const boardCounts = {};
  for (const issue of issues) {
    if (!issue.boardId) continue;
    if (!boardCounts[issue.boardId]) boardCounts[issue.boardId] = { tasks: 0, bugs: 0, openBugs: 0 };
    const c = boardCounts[issue.boardId];
    if (issue.type === 'bug') {
      c.bugs++;
      if (issue.status !== 'done') c.openBugs++;
    } else {
      c.tasks++;
    }
  }

  // Build teammate map from assignees.
  const teammateMap = new Map();
  for (const issue of issues) {
    if (!issue.assignee) continue;
    if (!teammateMap.has(issue.teammateId)) {
      teammateMap.set(issue.teammateId, {
        id: issue.assignee.id,
        name: issue.assignee.name,
        email: issue.assignee.email,
        boards: new Set(),
        totalTasks: 0,
        totalBugs: 0,
        openBugs: 0,
        doneTasks: 0,
        inProgress: 0,
        todo: 0,
      });
    }
    const tm = teammateMap.get(issue.teammateId);
    tm.boards.add(issue.boardId);
    if (issue.type === 'bug') {
      tm.totalBugs++;
      if (issue.status !== 'done') tm.openBugs++;
    } else {
      tm.totalTasks++;
    }
    if (issue.status === 'done') tm.doneTasks++;
    else if (issue.status === 'in_progress') tm.inProgress++;
    else tm.todo++;
  }

  const byTeammate = [...teammateMap.values()].map((tm) => ({
    ...tm,
    boards: [...tm.boards].filter(Boolean),
    boardCount: tm.boards.size,
  }));
  byTeammate.sort((a, b) => b.totalTasks + b.totalBugs - (a.totalTasks + a.totalBugs));

  const totals = {
    scope,
    teammates: byTeammate.length,
    boards: boards.length,
    tasks: issues.filter((i) => i.type === 'task').length,
    bugs: issues.filter((i) => i.type === 'bug').length,
    openBugs: issues.filter((i) => i.type === 'bug' && i.status !== 'done').length,
    done: issues.filter((i) => i.status === 'done').length,
    inProgress: issues.filter((i) => i.status === 'in_progress').length,
    todo: issues.filter((i) => i.status === 'todo').length,
    unassigned: issues.filter((i) => !i.teammateId).length,
  };

  return { boards, issues, byTeammate, totals, boardCounts };
}

/**
 * Compact dashboard payload: boards (with counts) + per-teammate aggregation +
 * totals. Does NOT include the raw issue list, so the response stays small
 * even on very large Jira instances. Cached per scope.
 */
export async function getSummary(scope = 'open') {
  return cached(
    `summary_${scope}`,
    async () => {
      const { boards, byTeammate, totals, boardCounts } = await loadAndAggregate(scope);
      const boardsWithCounts = boards.map((b) => ({
        ...b,
        ...(boardCounts[b.id] || { tasks: 0, bugs: 0, openBugs: 0 }),
      }));
      return { scope, boards: boardsWithCounts, byTeammate, totals };
    },
    5 * 60 * 1000
  );
}
