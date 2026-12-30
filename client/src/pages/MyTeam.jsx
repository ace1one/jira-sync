import React, { useEffect, useState, useCallback } from 'react';
import { useJira, useTeam, useMemberFilter } from '../App.jsx';
import { teamApi } from '../teamApi.js';
import StatCard from '../components/StatCard.jsx';
import Avatar from '../components/Avatar.jsx';
import ConnectBanner from '../components/ConnectBanner.jsx';
import SetupInstructions from '../components/SetupInstructions.jsx';
import AddMemberModal from '../components/AddMemberModal.jsx';
import UserReportModal from '../components/UserReportModal.jsx';
import ConfirmModal from '../components/ConfirmModal.jsx';
import {
  Donut,
  HBars,
  Legend,
  BUCKET_COLORS,
  mergeBugStatuses,
} from '../components/Charts.jsx';
import DateRangePicker from '../components/DateRangePicker.jsx';
import MemberMultiSelect from '../components/MemberMultiSelect.jsx';
import ExportMenu from '../components/ExportMenu.jsx';
import { exportReport } from '../exporters.js';
import {
  colorFor,
  DEFAULT_RANGE,
  isDefaultRange,
  rangeLabel,
  rangeSlug,
} from '../utils.js';

/**
 * My Team — the user's selected Jira teammates.
 *
 * Stats come from /api/team/stats, which uses the SAME assignee-based JQL as
 * the personal report modal, so the numbers on the cards always match what
 * you see inside a member's report (the old board-based summary missed
 * issues that live outside any board).
 */
export default function MyTeam() {
  const { status, loading } = useJira();
  const { team, removeMember } = useTeam();
  const memberFilter = useMemberFilter();
  const [stats, setStats] = useState(null);
  const [addOpen, setAddOpen] = useState(false);
  const [reportUser, setReportUser] = useState(null);
  const [error, setError] = useState(null);
  const [range, setRange] = useState(DEFAULT_RANGE);
  // Grid/table view for the merged Team Members section (remembered per browser).
  const [view, setView] = useState(() => {
    try {
      return localStorage.getItem('team-view') === 'table' ? 'table' : 'grid';
    } catch {
      return 'grid';
    }
  });
  const changeView = (v) => {
    setView(v);
    try {
      localStorage.setItem('team-view', v);
    } catch {
      /* ignore */
    }
  };
  // Remove flow state — hooks must run BEFORE the early "not connected"
  // return below, so they live here with the other hooks.
  const [removeTarget, setRemoveTarget] = useState(null);
  const [removing, setRemoving] = useState(false);

  const connected = status?.connected;

  const load = useCallback(() => {
    if (!connected) return;
    teamApi
      .stats('all', range)
      .then((d) => {
        setStats(d);
        setError(null);
      })
      .catch((err) => setError(err.message));
  }, [connected, range]);

  // Reload when the connection comes up AND whenever the team membership
  // changes (the server cache key includes the member list).
  useEffect(() => {
    load();
    const onRefresh = () => load();
    window.addEventListener('jira-refresh', onRefresh);
    return () => window.removeEventListener('jira-refresh', onRefresh);
  }, [load, team]);

  if (loading) return <div className="page-loading">Checking Jira connection…</div>;
  if (!status?.configured || !connected) return <SetupInstructions status={status} />;

  const members = stats?.members ?? [];
  // Shared member filter (default: everyone) — cards, charts, totals, table
  // and export below all use `shown`, so the filter narrows the whole page.
  const shown = members.filter((m) => memberFilter.isShown(m.accountId));
  const isFiltering = memberFilter.mode !== 'all';
  const filterMembers = members.length > 0 ? members : team;

  // Subtotal numbers for the stat cards, computed from the visible members
  // (the server's whole-team totals would not follow the filter).
  const doneBugs = shown.reduce((a, m) => a + m.bugs.done, 0);
  const openBugs = shown.reduce((a, m) => a + m.bugs.open, 0);
  const declinedTasks = shown.reduce((a, m) => a + m.tasks.declined, 0);
  const declinedBugs = shown.reduce((a, m) => a + m.bugs.declined, 0);
  const allBugs = shown.reduce((a, m) => a + m.bugs.total, 0);

  // Combined numbers across tasks + bugs for the whole team (all statuses).
  const teamTotals = shown.reduce(
    (acc, m) => ({
      assigned: acc.assigned + m.tasks.total + m.bugs.total,
      tasks: acc.tasks + m.tasks.total,
      bugs: acc.bugs + m.bugs.total,
      todo: acc.todo + m.tasks.todo + m.bugs.todo,
      inProgress: acc.inProgress + m.tasks.inProgress + m.bugs.inProgress,
      blocked: acc.blocked + m.tasks.blocked + m.bugs.blocked,
      open: acc.open + m.tasks.open + m.bugs.open,
      done: acc.done + m.tasks.done + m.bugs.done,
      declined: acc.declined + m.tasks.declined + m.bugs.declined,
    }),
    { assigned: 0, tasks: 0, bugs: 0, todo: 0, inProgress: 0, blocked: 0, open: 0, done: 0, declined: 0 }
  );

  // Bugs-only totals — these are the numbers the two bug charts show.
  const bugTotals = shown.reduce(
    (acc, m) => ({
      todo: acc.todo + m.bugs.todo,
      inProgress: acc.inProgress + m.bugs.inProgress,
      blocked: acc.blocked + m.bugs.blocked,
      done: acc.done + m.bugs.done,
      declined: acc.declined + m.bugs.declined,
    }),
    { todo: 0, inProgress: 0, blocked: 0, done: 0, declined: 0 }
  );

  // Work report rows: most assigned work first.
  const workRows = [...shown].sort(
    (a, b) => b.tasks.total + b.bugs.total - (a.tasks.total + a.bugs.total)
  );

  // The trash buttons open the reusable ConfirmModal; the actual removal
  // only runs after the user confirms inside it.
  const handleRemove = (m) => setRemoveTarget(m);

  const confirmRemove = async () => {
    if (!removeTarget) return;
    setRemoving(true);
    try {
      await removeMember(removeTarget.accountId);
      setRemoveTarget(null);
    } catch (err) {
      alert(err.message);
    } finally {
      setRemoving(false);
    }
  };

  // Overall work report: every assigned ticket (tasks + bugs), all statuses.
  const handleExport = (format) => {
    const cols = [
      { label: 'Teammate', get: (m) => m.name },
      { label: 'Email', get: (m) => m.email || '' },
      { label: 'Assigned', get: (m) => m.tasks.total + m.bugs.total },
      { label: 'All Tasks', get: (m) => m.tasks.total },
      { label: 'Open Tasks', get: (m) => m.tasks.open },
      { label: 'All Bugs', get: (m) => m.bugs.total },
      { label: 'Open Bugs', get: (m) => m.bugs.open },
      { label: 'In Progress', get: (m) => m.tasks.inProgress + m.bugs.inProgress },
      { label: 'Blocked', get: (m) => m.tasks.blocked + m.bugs.blocked },
      { label: 'Done', get: (m) => m.tasks.done + m.bugs.done },
      { label: 'Declined', get: (m) => m.tasks.declined + m.bugs.declined },
    ];
    exportReport(
      workRows,
      cols,
      {
        report: 'Team work report — every assigned ticket (tasks + bugs)',
        scope: 'All — tasks + bugs, every status',
        range: rangeLabel(range),
        members: isFiltering ? shown.map((m) => m.name).join(', ') : '',
      },
      `team-work-report_all_${rangeSlug(range)}_${new Date().toISOString().slice(0, 10)}`,
      format
    );
  };

  return (
    <div className="page">
      <ConnectBanner />
      <div className="page-header">
        <div>
          <h1><i className="fa-solid fa-users" aria-hidden="true" /> Team</h1>
          <p className="page-sub">
            {team.length === 0
              ? 'Add your teammates to see their work. The Dashboard page follows this list.'
              : `Your ${team.length} teammate${team.length === 1 ? '' : 's'} · live counts straight from Jira (all projects)${
                  isDefaultRange(range) ? '' : ` · ${rangeLabel(range)}`
                }. Add or remove people here — Dashboard and the reports follow this list.`}
          </p>
        </div>
        <div className="header-controls">
          {team.length > 0 && <MemberMultiSelect members={filterMembers} minWidth={200} />}
          {team.length > 0 && <DateRangePicker value={range} onChange={setRange} />}
          <button className="btn btn-primary" onClick={() => setAddOpen(true)}>
            + Add member
          </button>
        </div>
      </div>

      {error && <div className="form-error" style={{ marginBottom: 16 }}><i className="fa-solid fa-triangle-exclamation" aria-hidden="true" /> {error}</div>}

      {team.length === 0 ? (
        <div className="panel onboarding">
          <div className="onboarding-icon"><i className="fa-solid fa-users" aria-hidden="true" /></div>
          <h2>Build your team</h2>
          <p>
            Add the teammates you work with. This app will then show <strong>only their</strong>{' '}
            tasks, bugs, and reports — no noise from the whole company.
          </p>
          <button className="btn btn-primary" onClick={() => setAddOpen(true)}>
            + Add your first teammate
          </button>
        </div>
      ) : (
        <>
          <div className="stat-grid">
            <StatCard
              label="Assigned"
              value={teamTotals.assigned}
              iconClass="fa-clipboard-list"
              sub={`${teamTotals.tasks} tasks · ${teamTotals.bugs} bugs`}
            />
            <StatCard
              label="Open"
              value={teamTotals.open}
              iconClass="fa-folder-open"
              sub={`${teamTotals.todo} to do · ${teamTotals.inProgress} in progress${
                teamTotals.blocked > 0 ? ` · ${teamTotals.blocked} blocked` : ''
              }`}
            />
            <StatCard
              label="Done"
              value={teamTotals.done}
              iconClass="fa-circle-check"
              sub={`${teamTotals.done - doneBugs} tasks · ${doneBugs} bugs`}
            />
            <StatCard
              label="Declined"
              value={teamTotals.declined}
              iconClass="fa-circle-xmark"
              sub={`${declinedTasks} tasks · ${declinedBugs} bugs`}
            />
            <StatCard
              label="All Bugs"
              value={allBugs}
              iconClass="fa-bug"
              sub={`${openBugs} open · ${doneBugs} done · ${declinedBugs} declined`}
            />
            <StatCard
              label="Teammates"
              value={isFiltering ? shown.length : members.length || team.length}
              iconClass="fa-users"
              sub={isFiltering ? `of ${members.length} selected` : undefined}
            />
          </div>

          {members.length > 0 && shown.length === 0 && (
            <div className="panel">
              <div className="empty">
                <i className="fa-solid fa-users" aria-hidden="true" /> No members selected — use the member filter above to pick
                teammates, or choose <strong>All members</strong>.
              </div>
            </div>
          )}

          {shown.length > 0 && (
            <>
              <div className="chart-row">
                <div className="panel chart-card">
                  <div className="panel-header">
                    <h2><i className="fa-solid fa-chart-pie" aria-hidden="true" /> Team work by status</h2>
                    <span className="panel-hint">
                      all tasks + bugs{isDefaultRange(range) ? '' : ` · ${rangeLabel(range)}`}
                    </span>
                  </div>
                  <div className="chart-body">
                    {teamTotals.assigned === 0 ? (
                      <div className="empty">No issues in this range.</div>
                    ) : (
                      <>
                        <Donut
                          segments={[
                            { label: 'To Do', value: teamTotals.todo, color: BUCKET_COLORS.todo },
                            { label: 'In Progress', value: teamTotals.inProgress, color: BUCKET_COLORS.in_progress },
                            ...(teamTotals.blocked > 0
                              ? [{ label: 'Blocked', value: teamTotals.blocked, color: BUCKET_COLORS.blocked }]
                              : []),
                            { label: 'Done', value: teamTotals.done, color: BUCKET_COLORS.done },
                            { label: 'Declined', value: teamTotals.declined, color: BUCKET_COLORS.declined },
                          ]}
                          centerLabel="issues"
                        />
                        <Legend
                          items={[
                            { label: 'To Do', value: teamTotals.todo, color: BUCKET_COLORS.todo },
                            { label: 'In Progress', value: teamTotals.inProgress, color: BUCKET_COLORS.in_progress },
                            ...(teamTotals.blocked > 0
                              ? [{ label: 'Blocked', value: teamTotals.blocked, color: BUCKET_COLORS.blocked }]
                              : []),
                            { label: 'Done', value: teamTotals.done, color: BUCKET_COLORS.done },
                            { label: 'Declined', value: teamTotals.declined, color: BUCKET_COLORS.declined },
                          ]}
                        />
                      </>
                    )}
                  </div>
                </div>

                <div className="panel chart-card">
                  <div className="panel-header">
                    <h2><i className="fa-solid fa-chart-bar" aria-hidden="true" /> Workload</h2>
                    <span className="panel-hint">
                      tasks + bugs, split by To Do / In Progress / Blocked / Done / Declined
                    </span>
                  </div>
                  <div className="chart-body">
                    <HBars
                      rows={[...shown]
                        .sort(
                          (a, b) =>
                            b.tasks.total + b.bugs.total - (a.tasks.total + a.bugs.total)
                        )
                        .map((m) => {
                          const todo = m.tasks.todo + m.bugs.todo;
                          const inProgress = m.tasks.inProgress + m.bugs.inProgress;
                          const blocked = m.tasks.blocked + m.bugs.blocked;
                          const done = m.tasks.done + m.bugs.done;
                          const declined = m.tasks.declined + m.bugs.declined;
                          return {
                            label: m.name,
                            value: todo + inProgress + blocked + done + declined,
                            segments: [
                              { value: todo, color: BUCKET_COLORS.todo, title: `${m.name}: ${todo} to do` },
                              { value: inProgress, color: BUCKET_COLORS.in_progress, title: `${m.name}: ${inProgress} in progress` },
                              ...(blocked > 0
                                ? [{ value: blocked, color: BUCKET_COLORS.blocked, title: `${m.name}: ${blocked} blocked` }]
                                : []),
                              { value: done, color: BUCKET_COLORS.done, title: `${m.name}: ${done} done` },
                              { value: declined, color: BUCKET_COLORS.declined, title: `${m.name}: ${declined} declined` },
                            ],
                          };
                        })}
                    />
                    <Legend
                      items={[
                        { label: 'To Do', value: teamTotals.todo, color: BUCKET_COLORS.todo },
                        { label: 'In Progress', value: teamTotals.inProgress, color: BUCKET_COLORS.in_progress },
                        ...(teamTotals.blocked > 0
                          ? [{ label: 'Blocked', value: teamTotals.blocked, color: BUCKET_COLORS.blocked }]
                          : []),
                        { label: 'Done', value: teamTotals.done, color: BUCKET_COLORS.done },
                        { label: 'Declined', value: teamTotals.declined, color: BUCKET_COLORS.declined },
                      ]}
                    />
                  </div>
                </div>
              </div>

              <div className="chart-row">
                <div className="panel chart-card">
                  <div className="panel-header">
                    <h2><i className="fa-solid fa-bug" aria-hidden="true" /> Team bugs by status</h2>
                  <span className="panel-hint">
                    bugs only{isDefaultRange(range) ? '' : ` · ${rangeLabel(range)}`}
                  </span>
                </div>
                <div className="chart-body">
                  {mergeBugStatuses(shown).length === 0 ? (
                    <div className="empty">No bugs in this range.</div>
                  ) : (
                    <>
                      <Donut
                        segments={mergeBugStatuses(shown).map((s) => ({
                          label: s.name,
                          value: s.count,
                          color: BUCKET_COLORS[s.bucket] || '#64748b',
                        }))}
                        centerLabel="bugs"
                      />
                      <Legend
                        items={mergeBugStatuses(shown).map((s) => ({
                          label: s.name,
                          value: s.count,
                          color: BUCKET_COLORS[s.bucket] || '#64748b',
                        }))}
                      />
                    </>
                  )}
                </div>
              </div>

              <div className="panel chart-card">
                <div className="panel-header">
                  <h2><i className="fa-solid fa-bug" aria-hidden="true" /> Bugs per teammate</h2>
                  <span className="panel-hint">bugs only · split by To Do / In Progress / Blocked / Done / Declined</span>
                </div>
                <div className="chart-body">
                  <HBars
                    rows={[...shown]
                      .sort((a, b) => b.bugs.total - a.bugs.total)
                      .map((m) => ({
                        label: m.name,
                        value: m.bugs.total,
                        segments: [
                          { value: m.bugs.todo, color: BUCKET_COLORS.todo, title: `${m.name}: ${m.bugs.todo} to do` },
                          { value: m.bugs.inProgress, color: BUCKET_COLORS.in_progress, title: `${m.name}: ${m.bugs.inProgress} in progress` },
                          ...(m.bugs.blocked > 0
                            ? [{ value: m.bugs.blocked, color: BUCKET_COLORS.blocked, title: `${m.name}: ${m.bugs.blocked} blocked` }]
                            : []),
                          { value: m.bugs.done, color: BUCKET_COLORS.done, title: `${m.name}: ${m.bugs.done} done` },
                          { value: m.bugs.declined, color: BUCKET_COLORS.declined, title: `${m.name}: ${m.bugs.declined} declined` },
                        ],
                      }))}
                  />
                  <Legend
                    items={[
                      { label: 'To Do', value: bugTotals.todo, color: BUCKET_COLORS.todo },
                      { label: 'In Progress', value: bugTotals.inProgress, color: BUCKET_COLORS.in_progress },
                      ...(bugTotals.blocked > 0
                        ? [{ label: 'Blocked', value: bugTotals.blocked, color: BUCKET_COLORS.blocked }]
                        : []),
                      { label: 'Done', value: bugTotals.done, color: BUCKET_COLORS.done },
                      { label: 'Declined', value: bugTotals.declined, color: BUCKET_COLORS.declined },
                    ]}
                  />
                </div>
              </div>
            </div>
            </>
          )}

          <div className="panel bug-report-panel">
            <div className="panel-header">
              <h2><i className="fa-solid fa-users" aria-hidden="true" /> Team Members</h2>
              <div className="panel-header-actions">
                <span className="panel-hint">Click a person for the full report</span>
                <div className="view-toggle" aria-label="Switch between card and table view">
                  <button
                    type="button"
                    className={view === 'grid' ? 'active' : ''}
                    onClick={() => changeView('grid')}
                    title="Show teammate cards"
                  >
                    <i className="fa-solid fa-table-cells-large" aria-hidden="true" /> Grid
                  </button>
                  <button
                    type="button"
                    className={view === 'table' ? 'active' : ''}
                    onClick={() => changeView('table')}
                    title="Show the work report table"
                  >
                    <i className="fa-solid fa-table-list" aria-hidden="true" /> Table
                  </button>
                </div>
                <ExportMenu
                  small
                  onSelect={handleExport}
                  disabled={workRows.length === 0}
                />
              </div>
            </div>
            {!stats ? (
              <div className="page-loading">Loading teammate stats from Jira…</div>
            ) : view === 'grid' ? (
              shown.length === 0 ? (
                <div className="empty">
                  <i className="fa-solid fa-users" aria-hidden="true" /> No members selected — pick teammates in the member filter above.
                </div>
              ) : (
              <div className="team-grid">
                {shown.map((m) => {
                  const color = colorFor(m.accountId);
                  const inProgress = m.tasks.inProgress + m.bugs.inProgress;
                  const todo = m.tasks.todo + m.bugs.todo;
                  const blocked = m.tasks.blocked + m.bugs.blocked;
                  return (
                    <div
                      className="team-card"
                      key={m.accountId}
                      style={{ '--team-color': color }}
                      onClick={() => setReportUser(m)}
                    >
                      <div className="team-card-top">
                        <Avatar name={m.name} color={color} size={44} />
                        <button
                          className="icon-btn danger team-card-remove"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRemove(m);
                          }}
                          title="Remove from team"
                        >
                          <i className="fa-solid fa-trash-can" aria-hidden="true" />
                        </button>
                      </div>
                      <div className="team-card-name">{m.name}</div>
                      <div className="team-card-email">{m.email || '—'}</div>
                      <div className="team-card-stats">
                        <span
                          className="chip chip-task"
                          title={`${m.tasks.total} tasks · ${m.bugs.total} bugs`}
                        >
                          {m.tasks.total + m.bugs.total} assigned
                        </span>
                        <span
                          className={m.tasks.done + m.bugs.done > 0 ? 'chip chip-done' : 'chip chip-zero'}
                          title="Done (completed work)"
                        >
                          {m.tasks.done + m.bugs.done} done
                        </span>
                        <span
                          className={m.bugs.total > 0 ? 'chip chip-bug' : 'chip chip-zero'}
                          title={`${m.bugs.open} open · ${m.bugs.done} done`}
                        >
                          {m.bugs.total} bugs
                        </span>
                        <span
                          className={m.tasks.declined + m.bugs.declined > 0 ? 'chip chip-declined' : 'chip chip-zero'}
                          title="Declined / rejected / cancelled"
                        >
                          {m.tasks.declined + m.bugs.declined} declined
                        </span>
                      </div>
                      <div className="team-card-status">
                        {inProgress} in progress · {todo} to do
                        {blocked > 0 ? ` · ${blocked} blocked` : ''}
                      </div>
                      {m.error && (
                        <div className="team-card-error" title={m.error}>
                          <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" /> stats unavailable
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              )
            ) : workRows.length === 0 ? (
              <div className="empty">
                {isFiltering
                  ? 'No members selected — pick teammates in the member filter above.'
                  : 'Add teammates to see their work.'}
              </div>
            ) : (
              <div className="table-wrap">
                <table className="table bug-report">
                  <thead>
                    <tr>
                      <th>Teammate</th>
                      <th className="num" title="All tickets (tasks + bugs)">Assigned</th>
                      <th className="num" title="Open work (to do + in progress)">Open</th>
                      <th className="num" title="Tickets being worked on now">In Progress</th>
                      <th className="num" title="Done — all tickets (tasks + bugs)">Done</th>
                      <th className="num" title="Declined — all tickets (tasks + bugs)">Declined</th>
                      <th className="num" title="Bugs only"><i className="fa-solid fa-bug" aria-hidden="true" /> Bugs</th>
                      <th>Status Breakdown</th>
                      <th className="row-remove-col" title="Remove from team" />
                    </tr>
                  </thead>
                  <tbody>
                    {workRows.map((m) => {
                      const color = colorFor(m.accountId);
                      const assigned = m.tasks.total + m.bugs.total;
                      const open = m.tasks.open + m.bugs.open;
                      const todo = m.tasks.todo + m.bugs.todo;
                      const inProgress = m.tasks.inProgress + m.bugs.inProgress;
                      const blocked = m.tasks.blocked + m.bugs.blocked;
                      const done = m.tasks.done + m.bugs.done;
                      const declined = m.tasks.declined + m.bugs.declined;
                      return (
                        <tr key={m.accountId} onClick={() => setReportUser(m)} className="clickable-row">
                          <td>
                            <div className="cell-person">
                              <Avatar name={m.name} color={color} size={32} />
                              <div>
                                <div className="cell-name">{m.name}</div>
                                <div className="cell-role">{m.email || '—'}</div>
                              </div>
                            </div>
                          </td>
                          <td className="num">
                            <span className={assigned > 0 ? 'chip chip-task' : 'chip chip-zero'} title="All assigned tickets (tasks + bugs)">
                              {assigned}
                            </span>
                          </td>
                          <td className="num">
                            <span className={open > 0 ? 'chip chip-open' : 'chip chip-zero'} title="Open work (to do + in progress + blocked)">
                              {open}
                            </span>
                          </td>
                          <td className="num">{inProgress}</td>
                          <td className="num">{done}</td>
                          <td className="num">
                            {declined > 0 ? (
                              <span className="chip chip-declined" title="Declined / rejected / cancelled">{declined}</span>
                            ) : (
                              0
                            )}
                          </td>
                          <td className="num">
                            <span className={m.bugs.total > 0 ? 'chip chip-bug' : 'chip chip-zero'} title={`${m.bugs.open} open · ${m.bugs.done} done`}>
                              {m.bugs.total}
                            </span>
                          </td>
                          <td>
                            <div className="bd-chips">
                              {assigned === 0 ? (
                                <span className="bd-chip bd-none">No tickets</span>
                              ) : (
                                <>
                                  {todo > 0 && <span className="bd-chip bd-todo">To Do · {todo}</span>}
                                  {inProgress > 0 && (
                                    <span className="bd-chip bd-in_progress">In Progress · {inProgress}</span>
                                  )}
                                  {blocked > 0 && (
                                    <span className="bd-chip bd-blocked" title="Blocked — stuck, needs unblocking">
                                      Blocked · {blocked}
                                    </span>
                                  )}
                                  {done > 0 && <span className="bd-chip bd-done">Done · {done}</span>}
                                  {declined > 0 && (
                                    <span className="bd-chip bd-declined">Declined · {declined}</span>
                                  )}
                                </>
                              )}
                            </div>
                          </td>
                          <td className="row-remove">
                            <button
                              className="icon-btn danger"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRemove(m);
                              }}
                              title={`Remove ${m.name} from team`}
                            >
                              <i className="fa-solid fa-trash-can" aria-hidden="true" />
                            </button>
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
                        <strong>{teamTotals.assigned}</strong>
                      </td>
                      <td className="num">
                        <strong>{teamTotals.open}</strong>
                      </td>
                      <td className="num">
                        <strong>
                          {teamTotals.inProgress}
                        </strong>
                      </td>
                      <td className="num">
                        <strong>{teamTotals.done}</strong>
                      </td>
                      <td className="num">
                        <strong>{teamTotals.declined}</strong>
                      </td>
                      <td className="num">
                        <strong>{allBugs}</strong>
                      </td>
                      <td />
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      <AddMemberModal open={addOpen} onClose={() => setAddOpen(false)} />
      <UserReportModal user={reportUser} onClose={() => setReportUser(null)} />
      <ConfirmModal
        open={!!removeTarget}
        title="Remove teammate"
        message={
          removeTarget
            ? `Remove ${removeTarget.name} from your team? This only changes YOUR team list — nothing in Jira is modified, and other people's teams are unaffected.`
            : ''
        }
        confirmLabel="Remove"
        danger
        busy={removing}
        onConfirm={confirmRemove}
        onClose={() => setRemoveTarget(null)}
      />
    </div>
  );
}
