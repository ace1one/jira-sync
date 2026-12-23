import { AsyncLocalStorage } from 'node:async_hooks';

// ---------------------------------------------------------------------------
// Per-request team list.
//
// The team ("my teammates") lives in EACH VISITOR'S BROWSER (localStorage) —
// the server keeps no team of its own and stores nothing on disk. The client
// sends the team with team-dependent requests as:
//
//   X-Team-Members: base64( UTF-8 JSON array of {accountId, name, email, avatarUrl} )
//
// AsyncLocalStorage carries it through the async Jira calls made while
// handling the request, so getTeamStats/getTeamBoards/getTeamWorklogs/
// getTeamInsights all see the requesting visitor's team.
// ---------------------------------------------------------------------------

const store = new AsyncLocalStorage();
const MAX_MEMBERS = 200;

/** Express middleware: decode the request's team header into the ALS store. */
export function teamMiddleware(req, _res, next) {
  const header = req.headers['x-team-members'];
  let team = [];
  if (typeof header === 'string' && header) {
    try {
      const parsed = JSON.parse(Buffer.from(header, 'base64').toString('utf8'));
      if (Array.isArray(parsed)) {
        team = parsed
          .filter((m) => m && typeof m.accountId === 'string' && m.accountId)
          .slice(0, MAX_MEMBERS)
          .map((m) => ({
            accountId: m.accountId,
            name: typeof m.name === 'string' && m.name ? m.name : 'Unknown',
            email: typeof m.email === 'string' ? m.email : '',
            avatarUrl: typeof m.avatarUrl === 'string' ? m.avatarUrl : null,
          }));
      }
    } catch {
      /* malformed header → empty team */
    }
  }
  store.run({ team }, next);
}

/** The requesting visitor's team (possibly empty). */
export function getTeam() {
  return store.getStore()?.team || [];
}