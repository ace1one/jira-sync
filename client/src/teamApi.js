import { rangeQuery } from './utils.js';
import { credsHeaders } from './credentials.js';
import {
  getTeam,
  setTeam,
  isInitialized,
  addMember,
  removeMember,
  teamHeader,
} from './teamStore.js';

const BASE = '/api';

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

export const teamApi = {
  // The team lives in THIS browser's localStorage. First ever load migrates
  // from the old server-side team.json (GET /api/team) when one still exists;
  // deployments without that file simply start with an empty team.
  list: async () => {
    if (isInitialized()) return getTeam();
    try {
      const legacy = await request('/team');
      return setTeam(Array.isArray(legacy) ? legacy : []);
    } catch {
      return setTeam([]);
    }
  },
  add: async (member) => addMember(member),
  remove: async (accountId) => removeMember(accountId),
  // User search still runs on the server (it proxies the Jira directory).
  searchUsers: (q) => request(`/jira/users/search?q=${encodeURIComponent(q)}`),
  // Per-member stats across all projects (assignee-based — matches the
  // personal report modal). scope: 'all' (default) | 'open'.
  // range: { days } (last N days) or { from, to } custom "YYYY-MM-DD" range.
  // opts.me: also include the logged-in Jira user (badged "you" by the client).
  stats: (scope = 'all', range = {}, opts = {}) => {
    const q = rangeQuery(range);
    return request(
      `/team/stats?scope=${scope}&${q}${opts.me ? '&me=1' : ''}`,
      {},
      teamHeader()
    );
  },
  // Grouped ticket report: every ticket (tasks + bugs) assigned to each team
  // member, grouped per member — the Team page's group-wise report table.
  // scope: 'all' (default) | 'open'; range as in stats(); opts.me includes
  // the logged-in Jira user.
  report: (scope = 'all', range = {}, opts = {}) => {
    const q = rangeQuery(range);
    return request(
      `/team/report?scope=${scope}&${q}${opts.me ? '&me=1' : ''}`,
      {},
      teamHeader()
    );
  },
  // Boards where team members have open work. opts.me: include the
  // logged-in user's open work too.
  teamBoards: (opts = {}) =>
    request(`/team/boards${opts.me ? '?me=1' : ''}`, {}, teamHeader()),
};
