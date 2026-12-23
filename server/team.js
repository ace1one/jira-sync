import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// ---------------------------------------------------------------------------
// "My Team" storage — the user's selected Jira teammates.
// Persisted to server/data/team.json. A member is identified by Jira accountId.
// ---------------------------------------------------------------------------

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const TEAM_FILE = path.join(DATA_DIR, 'team.json');

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function load() {
  ensureDir();
  if (!fs.existsSync(TEAM_FILE)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(TEAM_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function save(list) {
  ensureDir();
  const tmp = TEAM_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(list, null, 2), 'utf8');
  fs.renameSync(tmp, TEAM_FILE);
}

let team = load();

export function listTeam() {
  return team;
}

export function addTeamMember({ accountId, name, email, avatarUrl }) {
  if (!accountId) return null;
  const existing = team.find((m) => m.accountId === accountId);
  if (existing) {
    // Refresh details in case they changed.
    if (name) existing.name = name;
    if (email) existing.email = email;
    if (avatarUrl) existing.avatarUrl = avatarUrl;
    save(team);
    return existing;
  }
  const member = {
    accountId,
    name: (name || 'Unknown').trim(),
    email: (email || '').trim(),
    avatarUrl: avatarUrl || null,
    addedAt: new Date().toISOString(),
  };
  team.push(member);
  save(team);
  return member;
}

export function removeTeamMember(accountId) {
  const before = team.length;
  team = team.filter((m) => m.accountId !== accountId);
  save(team);
  return team.length < before;
}

export function isTeamMember(accountId) {
  return team.some((m) => m.accountId === accountId);
}