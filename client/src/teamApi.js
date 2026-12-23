import { rangeQuery } from './utils.js';
import { credsHeaders } from './credentials.js';

const BASE = '/api';

async function request(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...credsHeaders() },
    ...options,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data;
}

export const teamApi = {
  list: () => request('/team'),
  add: (member) => request('/team', { method: 'POST', body: JSON.stringify(member) }),
  remove: (accountId) => request(`/team/${encodeURIComponent(accountId)}`, { method: 'DELETE' }),
  searchUsers: (q) => request(`/jira/users/search?q=${encodeURIComponent(q)}`),
  // Per-member stats across all projects (assignee-based — matches the
  // personal report modal). scope: 'all' (default) | 'open'.
  // range: { days } (last N days) or { from, to } custom "YYYY-MM-DD" range.
  // opts.me: also include the logged-in Jira user (badged "you" by the client).
  stats: (scope = 'all', range = {}, opts = {}) => {
    const q = rangeQuery(range);
    return request(`/team/stats?scope=${scope}&${q}${opts.me ? '&me=1' : ''}`);
  },
  // Boards where team members have open work. opts.me: include the
  // logged-in user's open work too.
  teamBoards: (opts = {}) => request(`/team/boards${opts.me ? '?me=1' : ''}`),
};
