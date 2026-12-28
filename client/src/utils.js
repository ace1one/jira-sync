const PALETTE = [
  '#3b82f6', // Blue
  '#8b5cf6', // Violet
  '#e11d48', // Rose
  '#d97706', // Amber
  '#0891b2', // Cyan
  '#16a34a', // Green
  '#64748b', // Slate
  '#c026d3', // Magenta
];

// Deterministic color from any string (e.g. a Jira accountId or name).
export function colorFor(seed = '') {
  let hash = 2166136261;
  const s = String(seed);
  for (let i = 0; i < s.length; i++) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return PALETTE[(hash >>> 0) % PALETTE.length];
}

// Assigns a guaranteed-distinct color from PALETTE to each id in `ids`
// (up to PALETTE.length), falling back to the next unused slot on collision.
export function buildColorMap(ids = []) {
  const map = new Map();
  const used = new Set();
  const unique = [...new Set(ids.filter(Boolean))];
  for (const id of unique) {
    let idx = PALETTE.indexOf(colorFor(id));
    for (let step = 0; step < PALETTE.length; step++) {
      const candidate = PALETTE[(idx + step) % PALETTE.length];
      if (!used.has(candidate)) {
        used.add(candidate);
        map.set(id, candidate);
        break;
      }
    }
    if (!map.has(id)) map.set(id, colorFor(id));
  }
  return map;
}

export function formatDate(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return iso;
  }
}

export function formatDateTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

/**
 * Format a work-log duration in HOURS — never days — so the team reads
 * totals directly: 9000 -> "2h 30m", 90000 -> "25h", 99000 -> "27h 30m",
 * 1800 -> "30m".
 */
export function formatSpent(totalSeconds = 0) {
  const s = Math.max(0, Math.round(Number(totalSeconds) || 0));
  if (s === 0) return '0h';
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  if (hours > 0) return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  return `${minutes}m`;
}

/** Work-log timestamp -> "Dec 22 · 2:30 PM" (browser local time). */
export function formatLogDate(iso) {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    const day = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    return `${day} · ${time}`;
  } catch {
    return iso;
  }
}

// --- Date ranges --------------------------------------------------------------

/**
 * A date-range filter value used across the app:
 *  - { days: N }            → issues updated in the last N days (N=0 = all time)
 *  - { from, to }           → custom inclusive "YYYY-MM-DD" range (wins over days)
 */
export const DEFAULT_RANGE = { days: 0, from: '', to: '' };

/** True when the range means "no date limit". */
export function isDefaultRange(r) {
  return !r || (!r.from && !r.to && !(r.days > 0));
}

/** Query-string fragment for API calls, e.g. "days=30&from=2026-12-01&to=…". */
export function rangeQuery(r = DEFAULT_RANGE) {
  const range = typeof r === 'number' ? { days: r } : r || DEFAULT_RANGE;
  const p = new URLSearchParams();
  p.set('days', String(range.days || 0));
  if (range.from) p.set('from', range.from);
  if (range.to) p.set('to', range.to);
  return p.toString();
}

/** Human label for a range, e.g. "last 7d" or "Dec 1 – Dec 22". */
export function rangeLabel(r = DEFAULT_RANGE) {
  const range = typeof r === 'number' ? { days: r } : r || DEFAULT_RANGE;
  if (range.from && range.to) return `${formatDate(range.from)} – ${formatDate(range.to)}`;
  if (range.from) return `from ${formatDate(range.from)}`;
  if (range.to) return `up to ${formatDate(range.to)}`;
  if (range.days > 0) return `last ${range.days}d`;
  return 'all time';
}

// --- Team stats -------------------------------------------------------------

/**
 * Merge the user's team (members) with per-teammate stats from the Jira
 * summary. Members with no open work still appear (with zeros).
 * @param {{ accountId: string }[]} team
 * @param {Array} byTeammate rows from the summary ({ id, totalTasks, totalBugs, ... })
 */
export function computeTeamStats(team, byTeammate) {
  const statsMap = new Map((byTeammate || []).map((r) => [r.id, r]));
  const members = (team || []).map((m) => {
    const s = statsMap.get(m.accountId);
    return {
      ...m,
      totalTasks: s?.totalTasks ?? 0,
      totalBugs: s?.totalBugs ?? 0,
      openBugs: s?.openBugs ?? 0,
      inProgress: s?.inProgress ?? 0,
      todo: s?.todo ?? 0,
      boardCount: s?.boardCount ?? 0,
      hasOpenWork: !!s,
    };
  });
  const totals = members.reduce(
    (acc, m) => ({
      tasks: acc.tasks + m.totalTasks,
      bugs: acc.bugs + m.totalBugs,
      openBugs: acc.openBugs + m.openBugs,
      inProgress: acc.inProgress + m.inProgress,
      todo: acc.todo + m.todo,
    }),
    { tasks: 0, bugs: 0, openBugs: 0, inProgress: 0, todo: 0 }
  );
  return { members, totals };
}

// --- CSV export -------------------------------------------------------------

/**
 * Build a CSV string from rows + column definitions.
 * @param {object[]} rows
 * @param {{ key?: string, label: string, get?: (row) => any }[]} columns
 */
export function toCsv(rows, columns) {
  const escape = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = columns.map((c) => escape(c.label)).join(',');
  const lines = rows.map((row) =>
    columns.map((c) => escape(c.get ? c.get(row) : row[c.key])).join(',')
  );
  return [header, ...lines].join('\r\n');
}

/** Trigger a CSV file download in the browser. */
export function downloadCsv(filename, csvString) {
  const blob = new Blob(['' + csvString], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Like toCsv, but with metadata lines at the top (report name, filter/scope,
 * date range, export time) followed by an empty separator line. This makes
 * the exported file self-explanatory when it is shared with others.
 * @param {object[]} rows
 * @param {{ key?: string, label: string, get?: (row) => any }[]} columns
 * @param {{ report?: string, scope?: string, range?: string }} meta
 */
export function toCsvWithMeta(rows, columns, meta = {}) {
  const escape = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const pairs = [];
  if (meta.report) pairs.push(['Report', meta.report]);
  if (meta.scope) pairs.push(['Filter (scope)', meta.scope]);
  if (meta.range) pairs.push(['Date range', meta.range]);
  if (meta.members) pairs.push(['Members', meta.members]);
  pairs.push(['Exported at', new Date().toLocaleString()]);
  const metaCsv = pairs.map(([k, v]) => `${escape(k)},${escape(v)}`).join('\r\n');
  return `${metaCsv}\r\n\r\n${toCsv(rows, columns)}`;
}

/** Filename-safe slug for a range, e.g. "alltime" or "2026-09-23_to_2026-12-22". */
export function rangeSlug(r = DEFAULT_RANGE) {
  const range = typeof r === 'number' ? { days: r } : r || DEFAULT_RANGE;
  if (range.from && range.to) return `${range.from}_to_${range.to}`;
  if (range.from) return `from_${range.from}`;
  if (range.to) return `up_to_${range.to}`;
  if (range.days > 0) return `last${range.days}d`;
  return 'alltime';
}
