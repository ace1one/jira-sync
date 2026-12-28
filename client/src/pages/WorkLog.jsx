import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useJira, useTeam, useMemberFilter } from '../App.jsx';
import { jiraApi } from '../jiraApi.js';
import Avatar from '../components/Avatar.jsx';
import Dropdown from '../components/Dropdown.jsx';
import MemberMultiSelect from '../components/MemberMultiSelect.jsx';
import DateRangePicker from '../components/DateRangePicker.jsx';
import SetupInstructions from '../components/SetupInstructions.jsx';
import { StatusBadge } from '../components/Badges.jsx';
import { buildColorMap, colorFor, formatSpent, formatLogDate, formatDate } from '../utils.js';

const DAILY_TARGET_SECONDS = 7.5 * 3600;

const VIEWS = [
  { id: 'calendar', label: 'Calendar', icon: 'fa-calendar-days', desc: 'Hours per day — the whole month at a glance' },
  { id: 'members', label: 'By member', icon: 'fa-user-group', desc: 'One strip per person — click a row to see their entries' },
  { id: 'summary', label: 'Summary', icon: 'fa-chart-simple', desc: 'Totals per teammate and per group' },
];

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DOW3 = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function localIso(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Project key of an entry, with a safe fallback (ticket prefix). */
function projectKeyOf(e) {
  return e.projectKey || (e.issueKey || '').split('-')[0] || 'OTHER';
}

/**
 * "Hours by group (project)" — a small, dependency-free table that breaks the
 * visible time entries down per Jira project. Shared by the Calendar and
 * Summary views so the team always sees *where* the hours went.
 */
function GroupBreakdown({ entries, totalSeconds, scopeLabel }) {
  const rows = useMemo(() => {
    const map = new Map();
    for (const e of entries) {
      const key = projectKeyOf(e);
      if (!map.has(key)) {
        map.set(key, {
          key,
          name: e.projectName || key,
          seconds: 0,
          entries: 0,
          members: new Set(),
        });
      }
      const r = map.get(key);
      if (e.projectName) r.name = e.projectName;
      r.seconds += e.spentSeconds || 0;
      r.entries += 1;
      r.members.add(e.authorId);
    }
    return [...map.values()].sort((a, b) => b.seconds - a.seconds);
  }, [entries]);

  if (rows.length === 0) return null;

  return (
    <div className="wl-groups">
      <div className="wl-groups-head">
        <h3><i className="fa-solid fa-layer-group" aria-hidden="true" /> Hours by group (project)</h3>
        <span className="wl-groups-scope">{scopeLabel}</span>
      </div>
      <div className="table-wrap">
        <table className="table wl-group-table">
          <thead>
            <tr>
              <th>Group (project)</th>
              <th className="num">Entries</th>
              <th className="num">People</th>
              <th className="num">Total time</th>
              <th>% of total hours</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <td>
                  <div className="wl-proj-cell">
                    <span className="wl-proj-key" title={r.name}>
                      {r.key}
                    </span>
                    <span className="wl-proj-name" title={r.name}>
                      {r.name || r.key}
                    </span>
                  </div>
                </td>
                <td className="num">{r.entries}</td>
                <td className="num">{r.members.size}</td>
                <td className="num wl-spent">{formatSpent(r.seconds)}</td>
                <td>
                  <div className="wl-share">
                    <div className="wl-bar">
                      <span
                        style={{
                          width: `${totalSeconds > 0 ? Math.round((r.seconds / totalSeconds) * 100) : 0}%`,
                        }}
                      />
                    </div>
                    <span className="wl-share-num">
                      {totalSeconds > 0 ? Math.round((r.seconds / totalSeconds) * 100) : 0}%
                    </span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td>
                <strong>All groups</strong>
              </td>
              <td className="num">
                <strong>{entries.length}</strong>
              </td>
              <td />
              <td className="num">
                <strong>{formatSpent(totalSeconds)}</strong>
              </td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

/**
 * Work Log — the team's time entries (Jira work logs), built to be read at a
 * glance:
 *  - Calendar:  the default view — a month heat grid of hours per day plus a
 *               "hours by group (project)" breakdown for the team or one person
 *  - By member: one row per teammate — a day-by-day heat strip (who logged
 *               what, when) that expands to their individual entries
 *  - Summary:   totals per teammate and per group
 *
 * Filters: selected members (shared multi-select, default: everyone) and one
 * group/project (or all).
 * List/Summary use a date-range filter (default: last 30 days); the calendar
 * navigates month by month and fetches exactly that month.
 */
export default function WorkLog() {
  const { status, loading } = useJira();
  const { team } = useTeam();
  const memberFilter = useMemberFilter();
  const connected = status?.connected;

  // Calendar first — it is the "team & group hours, calendar-wise" view.
  const [view, setView] = useState('calendar');
  const [range, setRange] = useState({ days: 30 });
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return { y: d.getFullYear(), m: d.getMonth() };
  });
  const [data, setData] = useState(null);
  const [loadingData, setLoadingData] = useState(false);
  const [error, setError] = useState(null);
  const [project, setProject] = useState('all');
  // Clicking a calendar day filters the views to that day (chip in toolbar).
  const [dayFilter, setDayFilter] = useState(null);

  // The window to fetch: the calendar shows one month; list/summary the range.
  // NOTE: `range` must stay in the deps — otherwise changing the date filter
  // in List/Summary would never trigger a refetch.
  const fetchRange = useMemo(() => {
    if (view !== 'calendar') return range;
    const mm = String(month.m + 1).padStart(2, '0');
    const last = new Date(month.y, month.m + 1, 0).getDate();
    return { from: `${month.y}-${mm}-01`, to: `${month.y}-${mm}-${String(last).padStart(2, '0')}` };
  }, [view, month, range]);

  const load = useCallback(() => {
    if (!connected) return;
    setLoadingData(true);
    jiraApi
      .teamWorklogs(fetchRange, { me: true })
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoadingData(false));
  }, [connected, fetchRange]);

  useEffect(() => {
    load();
    const onRefresh = () => load();
    window.addEventListener('jira-refresh', onRefresh);
    return () => window.removeEventListener('jira-refresh', onRefresh);
  }, [load]);

  const entries = data?.entries ?? [];
  const members = data?.members ?? team;
  const memberColorMap = useMemo(
    () => buildColorMap(members.map((m) => m.accountId)),
    [members]
  );
  const memberColor = (id) => memberColorMap.get(id) || colorFor(id);
  // Members currently shown, per the shared member filter (default: everyone).
  const shownMembers = members.filter((m) => memberFilter.isShown(m.accountId));

  // Groups (Jira projects) present in the fetched entries — biggest first.
  const projects = useMemo(() => {
    const map = new Map();
    for (const e of entries) {
      const key = projectKeyOf(e);
      if (!map.has(key)) map.set(key, { key, name: e.projectName || key, seconds: 0 });
      const p = map.get(key);
      if (e.projectName) p.name = e.projectName;
      p.seconds += e.spentSeconds || 0;
    }
    return [...map.values()].sort((a, b) => b.seconds - a.seconds);
  }, [entries]);
  const projectOptions = useMemo(
    () => [
      { value: 'all', label: 'All groups' },
      ...projects.map((p) => ({
        value: p.key,
        label: p.name && p.name !== p.key ? `${p.key} · ${p.name}` : p.key,
      })),
    ],
    [projects]
  );

  // Drop a stale project selection when the fetched data no longer contains it.
  useEffect(() => {
    if (project !== 'all' && !projects.some((p) => p.key === project)) setProject('all');
  }, [project, projects]);

  const visible = entries
    .filter((e) => memberFilter.isShown(e.authorId))
    .filter((e) => project === 'all' || projectKeyOf(e) === project)
    .filter((e) => !dayFilter || (e.started || '').slice(0, 10) === dayFilter);

  const idToName = useMemo(() => {
    const m = new Map();
    for (const e of entries) m.set(e.authorId, e.authorName);
    for (const mem of members) if (!m.has(mem.accountId)) m.set(mem.accountId, mem.name);
    return m;
  }, [entries, members]);

  // --- Summary: per-member aggregation -------------------------------------
  const summary = useMemo(() => {
    const map = new Map();
    for (const e of visible) {
      if (!map.has(e.authorId)) {
        map.set(e.authorId, { id: e.authorId, name: e.authorName, entries: 0, seconds: 0, days: new Set() });
      }
      const row = map.get(e.authorId);
      row.entries += 1;
      row.seconds += e.spentSeconds || 0;
      row.days.add((e.started || '').slice(0, 10));
    }
    return [...map.values()].sort((a, b) => b.seconds - a.seconds);
  }, [visible]);
  const summarySeconds = summary.reduce((a, r) => a + r.seconds, 0);

  // --- By member: expandable rows, per-day strips, day axis ------------------
  const [expanded, setExpanded] = useState(() => new Set());
  const toggleRow = useCallback((id) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  // Clicking a calendar day lands here filtered to that day — auto-expand
  // everyone who logged time that day (once per day filter).
  const autoExpandedFor = useRef(null);
  useEffect(() => {
    if (!dayFilter || !data) return;
    if (autoExpandedFor.current === dayFilter) return;
    autoExpandedFor.current = dayFilter;
    setExpanded(
      new Set(entries.filter((e) => (e.started || '').slice(0, 10) === dayFilter).map((e) => e.authorId))
    );
  }, [dayFilter, data, entries]);

  // Per-member per-day aggregation (respects the member/project/day filters).
  const memberDayMap = useMemo(() => {
    const map = new Map();
    for (const e of visible) {
      const day = (e.started || '').slice(0, 10);
      if (!day) continue;
      if (!map.has(e.authorId)) map.set(e.authorId, new Map());
      const dm = map.get(e.authorId);
      if (!dm.has(day)) dm.set(day, { seconds: 0, entries: 0 });
      const c = dm.get(day);
      c.seconds += e.spentSeconds || 0;
      c.entries += 1;
    }
    return map;
  }, [visible]);

  const maxMemberDay = useMemo(() => {
    let max = 0;
    for (const dm of memberDayMap.values()) {
      for (const c of dm.values()) if (c.seconds > max) max = c.seconds;
    }
    return max;
  }, [memberDayMap]);

  // Day axis for the strips — derived from the entries themselves so it works
  // for every range shape (including "All time"), capped at the most recent
  // 120 days so the strip stays readable.
  const strip = useMemo(() => {
    let min = null;
    let max = null;
    for (const e of visible) {
      const day = (e.started || '').slice(0, 10);
      if (!day) continue;
      if (!min || day < min) min = day;
      if (!max || day > max) max = day;
    }
    if (!min || !max) return { days: [], truncated: false };
    const capStart = localIso(new Date(Date.now() - 119 * 24 * 60 * 60 * 1000));
    const truncated = min < capStart;
    if (truncated) min = capStart;
    const days = [];
    const d = new Date(`${min}T00:00:00`);
    const end = new Date(`${max}T00:00:00`);
    while (d <= end) {
      days.push(localIso(d));
      d.setDate(d.getDate() + 1);
    }
    return { days, truncated };
  }, [visible]);

  // One row per visible teammate (zero-log members included — so "who forgot
  // to log" is visible at a glance), biggest time first.
  const memberRows = useMemo(() => {
    const byId = new Map(summary.map((r) => [r.id, r]));
    return shownMembers
      .map((m) => {
        const agg = byId.get(m.accountId);
        return {
          id: m.accountId,
          name: agg?.name || m.name || idToName.get(m.accountId) || 'Unknown',
          seconds: agg?.seconds || 0,
          entries: agg?.entries || 0,
          days: agg?.days?.size || 0,
        };
      })
      .sort((a, b) => b.seconds - a.seconds || a.name.localeCompare(b.name));
  }, [shownMembers, summary, idToName]);

  // Who's-who for the calendar legend: everyone who logged time in the
  // visible window, biggest first — maps each mini avatar to a real name.
  const calPeople = useMemo(() => {
    const totals = new Map();
    for (const [id, dm] of memberDayMap) {
      let seconds = 0;
      for (const c of dm.values()) seconds += c.seconds;
      totals.set(id, seconds);
    }
    return [...totals.entries()]
      .map(([id, seconds]) => ({ id, name: idToName.get(id) || id, seconds }))
      .sort((a, b) => b.seconds - a.seconds);
  }, [memberDayMap, idToName]);

  // --- Calendar: per-day aggregation ---------------------------------------
  const byDay = useMemo(() => {
    const map = new Map();
    for (const e of visible) {
      const day = (e.started || '').slice(0, 10);
      if (!day) continue;
      if (!map.has(day)) map.set(day, { seconds: 0, entries: 0, members: new Set() });
      const d = map.get(day);
      d.seconds += e.spentSeconds || 0;
      d.entries += 1;
      d.members.add(e.authorId);
    }
    return map;
  }, [visible]);

  const calCells = useMemo(() => {
    const first = new Date(month.y, month.m, 1);
    const startOffset = (first.getDay() + 6) % 7; // Monday-first grid
    const daysInMonth = new Date(month.y, month.m + 1, 0).getDate();
    const mm = String(month.m + 1).padStart(2, '0');
    const cells = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(`${month.y}-${mm}-${String(d).padStart(2, '0')}`);
    return cells;
  }, [month]);

  const maxDaySeconds = useMemo(() => {
    let max = 0;
    for (const iso of calCells) {
      if (!iso) continue;
      const d = byDay.get(iso);
      if (d && d.seconds > max) max = d.seconds;
    }
    return max;
  }, [calCells, byDay]);

  // Totals for the window shown in the calendar view.
  const monthStats = useMemo(() => {
    let seconds = 0;
    let count = 0;
    const days = new Set();
    const people = new Set();
    for (const iso of calCells) {
      if (!iso) continue;
      const d = byDay.get(iso);
      if (d) {
        seconds += d.seconds;
        count += d.entries;
        days.add(iso);
        for (const id of d.members) people.add(id);
      }
    }
    return { seconds, entries: count, activeDays: days.size, people: people.size };
  }, [calCells, byDay]);

  const todayIso = localIso(new Date());
  const monthLabel = new Date(month.y, month.m, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });
  const isCurrentMonth = month.y === new Date().getFullYear() && month.m === new Date().getMonth();

  const shiftMonth = (delta) => {
    setMonth((prev) => {
      const d = new Date(prev.y, prev.m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
  };

  if (loading) return <div className="page-loading">Checking Jira connection…</div>;
  if (!status?.configured || !connected) return <SetupInstructions status={status} />;

  const scopeName =
    memberFilter.mode === 'all'
      ? 'the whole team'
      : shownMembers.length === 0
        ? 'the selected members (none)'
        : shownMembers.length === 1
          ? shownMembers[0].name
          : `${shownMembers[0].name} +${shownMembers.length - 1} more`;
  const groupName =
    project === 'all' ? 'all groups' : (projects.find((p) => p.key === project)?.name || project);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1><i className="fa-solid fa-clock" aria-hidden="true" /> Work Log</h1>
          <p className="page-sub">
            Team &amp; group hours on Jira tickets — the calendar shows hours per day for the
            whole month, "By member" gives every person a daily strip (click a row for their
            entries), and the breakdown below shows where the time went per group.
          </p>
        </div>
        <div className="header-controls">
          <MemberMultiSelect members={members} minWidth={200} />
          <Dropdown
            value={project}
            options={projectOptions}
            onChange={setProject}
            title="Show logs of one group (project) or all of them"
            minWidth={200}
          />
        </div>
      </div>

      <div className="wl-toolbar">
        <div className="view-toggle" role="tablist" aria-label="Work log view">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              role="tab"
              aria-selected={view === v.id}
              className={view === v.id ? 'active' : ''}
              onClick={() => {
                setView(v.id);
                // The calendar IS the day selector — a day filter there would
                // hide all other days, so clear it when entering the calendar.
                if (v.id === 'calendar') setDayFilter(null);
              }}
              title={v.desc}
            >
              <i className={`fa-solid ${v.icon}`} aria-hidden="true" /> {v.label}
            </button>
          ))}
        </div>

        {dayFilter && (
          <button
            type="button"
            className="chip chip-open wl-daychip"
            onClick={() => setDayFilter(null)}
            title="Clear the day filter"
          >
            <i className="fa-solid fa-calendar-day" aria-hidden="true" /> {formatDate(dayFilter)} <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        )}

        {view === 'calendar' ? (
          <div className="cal-nav">
            <button type="button" className="icon-btn" onClick={() => shiftMonth(-1)} title="Previous month">
              <i className="fa-solid fa-chevron-left" aria-hidden="true" />
            </button>
            <span className="cal-title">{monthLabel}</span>
            <button type="button" className="icon-btn" onClick={() => shiftMonth(1)} title="Next month">
              <i className="fa-solid fa-chevron-right" aria-hidden="true" />
            </button>
            {!isCurrentMonth && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  const d = new Date();
                  setMonth({ y: d.getFullYear(), m: d.getMonth() });
                }}
              >
                This month
              </button>
            )}
          </div>
        ) : (
          <DateRangePicker value={range} onChange={setRange} />
        )}
      </div>

      {error && <div className="form-error" style={{ marginBottom: 16 }}><i className="fa-solid fa-triangle-exclamation" aria-hidden="true" /> {error}</div>}

      <div className="panel">
        {/* Always show the loading state while fetching — otherwise a stale
            previous view's data would appear under the new view until the
            fetch finishes (e.g. Calendar showing the date-range data). */}
        {loadingData ? (
          <div className="page-loading">Loading work logs from Jira…</div>
        ) : visible.length === 0 ? (
          <div className="empty">
            {dayFilter
              ? `No work logs on ${formatDate(dayFilter)}.`
              : `No work logs for ${scopeName}${project !== 'all' ? ` in ${groupName}` : ''} in this ${
                  view === 'calendar' ? 'month' : 'range'
                } yet.`}{' '}
            <i className="fa-solid fa-lightbulb" aria-hidden="true" /> Log time in Jira (open a ticket → <strong>⋯</strong> →{' '}
            <strong>Time tracking → Log work</strong>) and it will appear here.
          </div>
        ) : view === 'members' ? (
          <>
            <div className="wl-summary">
              <span className="chip chip-task" title="Work log entries in this view">
                {visible.length} entries
              </span>
              <span className="chip chip-open" title="Total time logged in this view">
                <i className="fa-solid fa-stopwatch" aria-hidden="true" /> {formatSpent(summarySeconds)} total
              </span>
              <span className="chip chip-done" title="Teammates who logged time in this view">
                {summary.length} active {summary.length === 1 ? 'member' : 'members'}
              </span>
              {strip.days.length > 0 && (
                <span className="chip chip-zero" title="Days covered by the strips below">
                  <i className="fa-solid fa-calendar-day" aria-hidden="true" /> {formatDate(strip.days[0])} –{' '}
                  {formatDate(strip.days[strip.days.length - 1])}
                  {strip.truncated ? ' · most recent 120 days' : ''}
                </span>
              )}
              {data?.truncated && (
                <span className="chip chip-zero" title="Too many entries — showing the most recent ones">
                  showing most recent
                </span>
              )}
            </div>
            <div className="wl-members">
              {memberRows.map((row) => {
                const dm = memberDayMap.get(row.id);
                const open = expanded.has(row.id);
                const rowEntries = open
                  ? visible
                      .filter((e) => e.authorId === row.id)
                      .sort((a, b) => (b.started || '').localeCompare(a.started || ''))
                  : [];
                return (
                  <div className={`wl-mrow${open ? ' open' : ''}`} key={row.id}>
                    <div
                      className="wl-mhead"
                      role="button"
                      tabIndex={0}
                      aria-expanded={open}
                      onClick={() => toggleRow(row.id)}
                      onKeyDown={(ev) => {
                        if (ev.key === 'Enter' || ev.key === ' ') {
                          ev.preventDefault();
                          toggleRow(row.id);
                        }
                      }}
                      title={row.entries > 0 ? 'Click to see this person’s entries' : 'No logs in this range'}
                    >
                      <Avatar name={row.name} color={memberColor(row.id)} size={30} />
                      <div className="wl-mid">
                        <span className="wl-mname">{row.name}</span>
                        <span className="wl-mstats">
                          <em className="wl-mtotal" title="Total time logged">
                            {formatSpent(row.seconds)}
                          </em>
                          <em title="Work log entries">
                            {row.entries} {row.entries === 1 ? 'entry' : 'entries'}
                          </em>
                          <em title="Days with logged time">
                            {row.days} {row.days === 1 ? 'day' : 'days'}
                          </em>
                        </span>
                      </div>
                      <div className="wl-mviz" aria-hidden="true">
                        <div className="wl-strip">
                          {strip.days.map((iso) => {
                            const c = dm?.get(iso);
                            const sec = c?.seconds || 0;
                            const lv =
                              maxMemberDay > 0 && sec > 0
                                ? Math.max(1, Math.ceil((sec / maxMemberDay) * 4))
                                : 0;
                            const dow = new Date(`${iso}T00:00:00`).getDay();
                            return (
                              <span
                                key={iso}
                                className={[
                                  'wl-scell',
                                  lv ? `lv${lv}` : '',
                                  dow === 0 || dow === 6 ? 'weekend' : '',
                                  iso === todayIso ? 'today' : '',
                                ]
                                  .filter(Boolean)
                                  .join(' ')}
                                title={`${formatDate(iso)} · ${
                                  sec > 0
                                    ? `${formatSpent(sec)} · ${c.entries} ${c.entries === 1 ? 'entry' : 'entries'}`
                                    : 'no work logged'
                                }`}
                              />
                            );
                          })}
                        </div>
                        {/* Day axis under the strip — dates stay visible
                            instead of hover-only: weekday + day number per
                            cell, weekends tinted, month tag where the month
                            changes. Sits in the same scroller as the strip,
                            so both scroll together and stay aligned. */}
                        <div className="wl-axis">
                          {strip.days.map((iso) => {
                            const monthStart =
                              iso === strip.days[0] || iso.slice(8, 10) === '01';
                            const dow = new Date(`${iso}T00:00:00`).getDay();
                            const weekend = dow === 0 || dow === 6;
                            return (
                              <span
                                key={iso}
                                className={`wl-acell${weekend ? ' weekend' : ''}${iso === todayIso ? ' today' : ''}`}
                              >
                                {monthStart && (
                                  <em className="wl-amonth">
                                    {new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, {
                                      month: 'short',
                                    })}
                                  </em>
                                )}
                                <span className="wl-adow">{DOW3[dow]}</span>
                                <span className="wl-anum">{Number(iso.slice(8, 10))}</span>
                              </span>
                            );
                          })}
                        </div>
                      </div>
                      <i
                        className={`fa-solid fa-chevron-${open ? 'up' : 'down'} wl-mchev`}
                        aria-hidden="true"
                      />
                    </div>
                    {open && (
                      <div className="wl-mexpand">
                        {rowEntries.length === 0 ? (
                          <div className="wl-mnone">No work logged by {row.name} in this range.</div>
                        ) : (
                          <ul className="wl-elogs">
                            {rowEntries.map((e) => (
                              <li className="wl-e" key={e.id}>
                                <span className="wl-e-when" title={e.started}>
                                  {formatLogDate(e.started)}
                                </span>
                                <span className="wl-proj-key" title={e.projectName || projectKeyOf(e)}>
                                  {projectKeyOf(e)}
                                </span>
                                <a
                                  className="wl-ticket"
                                  href={e.issueUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  title="Open this ticket in Jira"
                                >
                                  <span className="wl-key">{e.issueKey}</span>
                                  <span className="wl-title">{e.issueTitle}</span>
                                  {e.issueStatusBucket && <StatusBadge status={e.issueStatusBucket} />}
                                </a>
                                <span className="num wl-spent">{formatSpent(e.spentSeconds)}</span>
                                {e.comment ? (
                                  <span className="wl-comment wl-e-comment" title={e.comment}>
                                    {e.comment}
                                  </span>
                                ) : null}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        ) : view === 'summary' ? (
          <>
            <div className="wl-summary">
              <span className="chip chip-task">{visible.length} entries</span>
              <span className="chip chip-open"><i className="fa-solid fa-stopwatch" aria-hidden="true" /> {formatSpent(summarySeconds)} total</span>
              <span className="chip chip-done" title="Teammates who logged time in this view">
                {summary.length} active {summary.length === 1 ? 'member' : 'members'}
              </span>
              <span className="chip chip-zero" title="Groups (projects) with logged time in this view">
                {new Set(visible.map(projectKeyOf)).size} active{' '}
                {new Set(visible.map(projectKeyOf)).size === 1 ? 'group' : 'groups'}
              </span>
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Member</th>
                    <th className="num">Entries</th>
                    <th className="num">Total time</th>
                    <th className="num">Avg / day</th>
                    <th>Daily target (7.5h)</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.map((r) => {
                    const avgSec = r.days.size > 0 ? r.seconds / r.days.size : 0;
                    const targetPct = Math.min(
                      100,
                      Math.round((avgSec / DAILY_TARGET_SECONDS) * 100)
                    );
                    return (
                    <tr key={r.id}>
                      <td>
                        <div className="cell-person">
                          <Avatar name={r.name} color={memberColor(r.id)} size={28} />
                          <div className="cell-name">{r.name}</div>
                        </div>
                      </td>
                      <td className="num">{r.entries}</td>
                      <td className="num wl-spent">{formatSpent(r.seconds)}</td>
                      <td className="num">
                        {r.days.size > 0 ? formatSpent(avgSec) : '—'}
                      </td>
                      <td>
                        <div className="wl-share" title="Avg hours per active day vs 7.5h target (capped at 100%)">
                          <div className="wl-bar">
                            <span style={{ width: `${targetPct}%` }} />
                          </div>
                          <span className="wl-share-num">{targetPct}%</span>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td>
                      <strong>Team total</strong>
                    </td>
                    <td className="num">
                      <strong>{visible.length}</strong>
                    </td>
                    <td className="num">
                      <strong>{formatSpent(summarySeconds)}</strong>
                    </td>
                    <td />
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
            <GroupBreakdown
              entries={visible}
              totalSeconds={summarySeconds}
              scopeLabel={`${scopeName} · ${groupName}`}
            />
          </>
        ) : (
          <>
            <div className="cal-summary">
              <span className="cal-total" title="Total time logged in this view">
                <i className="fa-solid fa-stopwatch" aria-hidden="true" /> {formatSpent(monthStats.seconds)}
              </span>
              <span className="chip chip-open" title="Total time logged in this month">
                logged in {monthLabel}
              </span>
              <span className="chip chip-task" title="Work log entries in this month">
                {monthStats.entries} {monthStats.entries === 1 ? 'entry' : 'entries'}
              </span>
              <span className="chip chip-done" title="People who logged time in this month">
                <i className="fa-solid fa-users" aria-hidden="true" /> {monthStats.people} {monthStats.people === 1 ? 'person' : 'people'}
              </span>
              <span className="chip chip-zero" title="Days with logged time in this month">
                <i className="fa-solid fa-calendar-day" aria-hidden="true" /> {monthStats.activeDays} active {monthStats.activeDays === 1 ? 'day' : 'days'}
              </span>
              {memberFilter.mode !== 'all' && (
                <span className="cal-member-chip">
                  <i className="fa-solid fa-users" aria-hidden="true" />{' '}
                  {shownMembers.length === 0
                    ? 'no members selected'
                    : shownMembers.length <= 3
                      ? shownMembers.map((m) => m.name).join(', ')
                      : `${shownMembers.length} selected`}
                </span>
              )}
              {project !== 'all' && (
                <span className="cal-member-chip"><i className="fa-solid fa-layer-group" aria-hidden="true" /> {groupName}</span>
              )}
            </div>
            <div className="cal-grid" role="grid" aria-label={`Work log calendar — ${monthLabel}`}>
              {DOW.map((d) => (
                <div className="cal-dow" key={d}>
                  {d}
                </div>
              ))}
              {calCells.map((iso, i) => {
                if (!iso)
                  return <div className="cal-cell empty" key={`empty-${i}`} aria-hidden="true" />;
                const day = byDay.get(iso);
                const sec = day?.seconds || 0;
                const level =
                  maxDaySeconds > 0 && sec > 0
                    ? Math.max(1, Math.ceil((sec / maxDaySeconds) * 4))
                    : 0;
                const weekend = i % 7 >= 5;
                return (
                  <div
                    key={iso}
                    role="gridcell"
                    className={[
                      'cal-cell',
                      level ? `lv${level}` : '',
                      iso === todayIso ? 'today' : '',
                      weekend ? 'weekend' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    onClick={() => {
                      // Jump to the List view filtered to this day (and make
                      // sure the fetched range covers the day's month).
                      const ym = iso.slice(0, 7);
                      const last = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate();
                      setRange({ from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, '0')}` });
                      setDayFilter(iso);
                      setView('members');
                    }}
                    title={
                      day
                        ? `${formatDate(iso)} · ${formatSpent(sec)} · ${day.entries} ${
                            day.entries === 1 ? 'entry' : 'entries'
                          } · ${[...day.members].map((id) => idToName.get(id) || id).join(', ')} — click to see the logs`
                        : `${formatDate(iso)} · no work logged — click to see the logs`
                    }
                  >
                    <span className="cal-daynum">{Number(iso.slice(8, 10))}</span>
                    {day && day.members.size > 0 && (
                      <span className="cal-members" aria-hidden="true">
                        {[...day.members].slice(0, 4).map((id) => (
                          <Avatar key={id} name={idToName.get(id) || id} color={memberColor(id)} size={18} />
                        ))}
                        {day.members.size > 4 && (
                          <span className="cal-dot-more">+{day.members.size - 4}</span>
                        )}
                      </span>
                    )}
                    {sec > 0 && <span className="cal-hours">{formatSpent(sec)}</span>}
                  </div>
                );
              })}
            </div>
            {calPeople.length > 0 && (
              <div className="cal-people">
                <span className="cal-people-label">Who logged time</span>
                {calPeople.map((p) => (
                  <span
                    className="cal-person"
                    key={p.id}
                    title={`${p.name} · ${formatSpent(p.seconds)} in ${monthLabel}`}
                  >
                    <Avatar name={p.name} color={memberColor(p.id)} size={20} />
                    {p.name}
                  </span>
                ))}
              </div>
            )}
            <div className="cal-legend" aria-hidden="true">
              <span>Less</span>
              <span className="cal-lg lv0" />
              <span className="cal-lg lv1" />
              <span className="cal-lg lv2" />
              <span className="cal-lg lv3" />
              <span className="cal-lg lv4" />
              <span>More</span>
            </div>
            <GroupBreakdown
              entries={visible}
              totalSeconds={monthStats.seconds}
              scopeLabel={`${monthLabel} · ${scopeName} · ${groupName}`}
            />
          </>
        )}
      </div>
    </div>
  );
}
