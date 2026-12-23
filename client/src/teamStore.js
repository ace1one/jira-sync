// ---------------------------------------------------------------------------
// "My Team" — the visitor's selected Jira teammates.
//
// The team lives in THIS browser's localStorage (per-visitor: everyone who
// opens the app manages their own team; the server keeps nothing on disk).
// It is sent to the server as an X-Team-Members header (base64 JSON) on
// team-dependent requests — see teamHeader().
// ---------------------------------------------------------------------------

const LS_KEY = 'jiraBoardTracker.team.v1';

// Exported so the smoke test can pre-seed the same storage key.
export { LS_KEY };

const MAX_MEMBERS = 200;

// Module-level mirror: undefined = never loaded, null = never initialized,
// array = the team.
let cachedTeam;

function load() {
  if (cachedTeam !== undefined) return cachedTeam;
  try {
    const raw = localStorage.getItem(LS_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    cachedTeam = Array.isArray(parsed) ? parsed : null;
  } catch {
    cachedTeam = null;
  }
  return cachedTeam;
}

/** True once a team has been stored in this browser (even an empty one). */
export function isInitialized() {
  return load() !== null;
}

export function getTeam() {
  return load() || [];
}

function persist(list) {
  cachedTeam = list;
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(list));
  } catch {
    /* e.g. private browsing — team still works for this session */
  }
  return list;
}

/** Overwrite the stored team (used by the one-time legacy migration). */
export function setTeam(list) {
  return persist(Array.isArray(list) ? list : []);
}

/** Add or refresh a member. Returns the saved member object (or null). */
export function addMember(member) {
  if (!member || !member.accountId) return null;
  const list = getTeam().slice();
  const existing = list.find((m) => m.accountId === member.accountId);
  let saved;
  if (existing) {
    if (member.name) existing.name = member.name;
    if (member.email) existing.email = member.email;
    if (member.avatarUrl) existing.avatarUrl = member.avatarUrl;
    saved = existing;
  } else {
    saved = {
      accountId: member.accountId,
      name: (member.name || 'Unknown').trim(),
      email: (member.email || '').trim(),
      avatarUrl: member.avatarUrl || null,
      addedAt: new Date().toISOString(),
    };
    list.push(saved);
  }
  persist(list.slice(0, MAX_MEMBERS));
  return saved;
}

/** Remove a member by accountId. */
export function removeMember(accountId) {
  persist(getTeam().filter((m) => m.accountId !== accountId));
  return { deleted: true };
}

/**
 * Headers for team-dependent requests: base64(UTF-8 JSON) of the team,
 * decoded by the server's requestTeam.js middleware.
 */
export function teamHeader() {
  const list = getTeam();
  if (list.length === 0) return {};
  const json = JSON.stringify(list.slice(0, MAX_MEMBERS));
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return { 'X-Team-Members': btoa(bin) };
}