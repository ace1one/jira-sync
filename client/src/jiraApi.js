import { rangeQuery } from './utils.js';
import { credsHeaders } from './credentials.js';
import { teamHeader } from './teamStore.js';

const BASE = '/api/jira';

async function request(path, options = {}, extraHeaders = {}) {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...credsHeaders(), ...extraHeaders },
    ...options,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data;
}

export const jiraApi = {
  status: () => request('/status'),
  config: () => request('/config'),
  me: () => request('/me'),
  boards: () => request('/boards'),
  summary: (scope = 'open') => request(`/summary?scope=${scope}`),
  stats: (scope = 'open') => request(`/stats?scope=${scope}`),
  boardIssues: (boardId, scope = 'open') =>
    request(`/boards/${encodeURIComponent(boardId)}/issues?scope=${scope}`),
  search: (q) => request(`/search?q=${encodeURIComponent(q)}`),
  refresh: () => request('/refresh', { method: 'POST' }),
  // Reports
  // range: { days } (last N days) or { from, to } custom "YYYY-MM-DD" range.
  userIssues: (accountId, scope = 'open', range = {}) =>
    request(
      `/user/issues?accountId=${encodeURIComponent(accountId)}&scope=${scope}&${rangeQuery(range)}`
    ),
  activity: (range = { days: 7 }) => request(`/activity?${rangeQuery(range)}`),
  // The logged-in user's own report (stats + issues in one call).
  myReport: (scope = 'open', range = {}) =>
    request(`/my-report?scope=${scope}&${rangeQuery(range)}`),
  // Home-page team insights: recently completed, overdue, due-soon.
  teamInsights: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request(`/team-insights${q ? `?${q}` : ''}`, {}, teamHeader());
  },
  // Team work logs: time entries on team tickets (who, which ticket, how
  // much, comment). range defaults to the last 30 days.
  teamWorklogs: (range = { days: 30 }, opts = {}) => {
    const p = new URLSearchParams(rangeQuery(range));
    if (opts.me) p.set('me', '1');
    if (opts.limit) p.set('limit', String(opts.limit));
    return request(`/team-worklogs?${p}`, {}, teamHeader());
  },
  // Standup: what changed for the team since an ISO timestamp.
  standup: (sinceIso) => request(`/standup?since=${encodeURIComponent(sinceIso)}`, {}, teamHeader()),
};
