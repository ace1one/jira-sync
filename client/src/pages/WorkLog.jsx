import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { useJira, useTeam, useMemberFilter } from '../App.jsx';
import { jiraApi } from '../jiraApi.js';
import Avatar from '../components/Avatar.jsx';
import Dropdown from '../components/Dropdown.jsx';
import MemberMultiSelect from '../components/MemberMultiSelect.jsx';
import DateRangePicker from '../components/DateRangePicker.jsx';
import SetupInstructions from '../components/SetupInstructions.jsx';
import { StatusBadge } from '../components/Badges.jsx';
import { colorFor, formatSpent, formatLogDate, formatDate } from '../utils.js';

const VIEWS = [
  { id: 'calendar', label: 'Calendar', icon: 'fa-calendar-days', desc: 'Hours per day — the whole month at a glance' },
  { id: 'list', label: 'List', icon: 'fa-list', desc: 'Every time entry, newest first' },
  { id: 'summary', label: 'Summary', icon: 'fa-chart-simple', desc: 'Totals per teammate and per group' },
];

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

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
              <th>Share of time</th>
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
                      {r.name !== r.key ? r.name : '—'}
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
 *  - List:      every entry (who, which ticket, spent, comment)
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
            whole month, and the breakdown below it shows where the time went per group.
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
        ) : view === 'list' ? (
          <>
            <div className="wl-summary">
              <span className="chip chip-task" title="Work log entries in this view">
                {visible.length} entries
              </span>
              <span className="chip chip-open" title="Total time logged in this view">
                <i className="fa-solid fa-stopwatch" aria-hidden="true" /> {formatSpent(visible.reduce((a, e) => a + (e.spentSeconds || 0), 0))} total
              </span>
              {data?.truncated && (
                <span className="chip chip-zero" title="Too many entries — showing the most recent ones">
                  showing most recent
                </span>
              )}
            </div>
            <div className="table-wrap">
              <table className="table worklog-table">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Member</th>
                    <th>Group</th>
                    <th>Ticket</th>
                    <th className="num">Spent</th>
                    <th>Comment</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((e) => (
                    <tr key={e.id}>
                      <td className="wl-when" title={e.started}>
                        {formatLogDate(e.started)}
                      </td>
                      <td>
                        <div className="cell-person">
                          <Avatar name={e.authorName} color={colorFor(e.authorId)} size={28} />
                          <div className="cell-name">{e.authorName}</div>
                        </div>
                      </td>
                      <td>
                        <span className="wl-proj-key" title={e.projectName || projectKeyOf(e)}>
                          {projectKeyOf(e)}
                        </span>
                      </td>
                      <td>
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
                      </td>
                      <td className="num wl-spent">{formatSpent(e.spentSeconds)}</td>
                      <td>
                        {e.comment ? (
                          <span className="wl-comment" title={e.comment}>
                            {e.comment}
                          </span>
                        ) : (
                          <span className="wl-nocomment">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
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
                    <th>Share of team time</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <div className="cell-person">
                          <Avatar name={r.name} color={colorFor(r.id)} size={28} />
                          <div className="cell-name">{r.name}</div>
                        </div>
                      </td>
                      <td className="num">{r.entries}</td>
                      <td className="num wl-spent">{formatSpent(r.seconds)}</td>
                      <td className="num">
                        {r.days.size > 0 ? formatSpent(r.seconds / r.days.size) : '—'}
                      </td>
                      <td>
                        <div className="wl-share">
                          <div className="wl-bar">
                            <span
                              style={{
                                width: `${summarySeconds > 0 ? Math.round((r.seconds / summarySeconds) * 100) : 0}%`,
                              }}
                            />
                          </div>
                          <span className="wl-share-num">
                            {summarySeconds > 0 ? Math.round((r.seconds / summarySeconds) * 100) : 0}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))}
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
                      setView('list');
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
                          <span key={id} className="cal-dot" style={{ background: colorFor(id) }} />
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
