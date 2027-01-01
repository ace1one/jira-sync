import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useJira, useTeam } from '../App.jsx';
import { jiraApi } from '../jiraApi.js';
import Avatar from '../components/Avatar.jsx';
import ConnectBanner from '../components/ConnectBanner.jsx';
import SetupInstructions from '../components/SetupInstructions.jsx';
import { StatusBadge, PriorityBadge, TypeBadge } from '../components/Badges.jsx';
import { Donut, HBars, Legend, BUCKET_COLORS, BUCKET_LABELS } from '../components/Charts.jsx';
import DateRangePicker from '../components/DateRangePicker.jsx';
import ExportMenu from '../components/ExportMenu.jsx';
import { exportReport } from '../exporters.js';
import {
  colorFor,
  formatDate,
  formatSpent,
  DEFAULT_RANGE,
  isDefaultRange,
  rangeLabel,
  rangeSlug,
} from '../utils.js';

/**
 * My Report — YOUR OWN Jira work (the account connected in .env).
 *
 * This is separate from "My Team" (which is only about the teammates you
 * choose) and "Team Reports" (which is only about them). Here you get your
 * own stats, charts, full issue list, date range and Excel/PDF export.
 */
export default function MyReport() {
  const { status, loading } = useJira();
  const { team } = useTeam();
  const [scope, setScope] = useState('open');
  const [statusFilter, setStatusFilter] = useState('all');
  const [range, setRange] = useState(DEFAULT_RANGE);
  const [data, setData] = useState(null);
  const [loadingData, setLoadingData] = useState(false);
  const [error, setError] = useState(null);

  const connected = status?.connected;
  const me = status?.user || null;
  const inTeam = useMemo(
    () => !!me && team.some((t) => t.accountId === me.accountId),
    [team, me]
  );

  const load = useCallback(() => {
    if (!connected || !me?.accountId) return;
    setLoadingData(true);
    jiraApi
      .myReport(scope, range)
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoadingData(false));
  }, [connected, me?.accountId, scope, range]);

  useEffect(() => {
    load();
    const onRefresh = () => load();
    window.addEventListener('jira-refresh', onRefresh);
    return () => window.removeEventListener('jira-refresh', onRefresh);
  }, [load, team]);

  // NOTE: all hooks must run before the conditional returns below, or the
  // hook count changes between the loading render and the loaded render
  // ("Rendered more hooks than during the previous render").
  const stats = data?.stats;
  const issues = data?.issues ?? [];
  const filteredIssues = useMemo(() => {
    if (statusFilter === 'all') return issues;
    return issues.filter((i) => i.status === statusFilter);
  }, [issues, statusFilter]);

  if (loading) return <div className="page-loading">Checking Jira connection…</div>;
  if (!status?.configured || !connected) return <SetupInstructions status={status} />;
  if (!me) return <div className="page-loading">Loading your Jira account…</div>;

  const isOpen = scope === 'open';
  const rangeHint = isDefaultRange(range) ? '' : ` · ${rangeLabel(range)}`;
  const inProgress = stats ? stats.tasks.inProgress + stats.bugs.inProgress : 0;
  const todo = stats ? stats.tasks.todo + stats.bugs.todo : 0;
  const blocked = stats ? stats.tasks.blocked + stats.bugs.blocked : 0;
  const done = stats ? stats.tasks.done + stats.bugs.done : 0;
  const declined = stats ? stats.tasks.declined + stats.bugs.declined : 0;
  const bugStatuses = stats?.bugs?.byStatus ?? [];
  const color = colorFor(me.accountId);

  const handleExport = (format) => {
    const cols = [
      // The ticket key is the clickable link — it opens the issue in Jira
      // from both the Excel and the PDF export.
      { label: 'Ticket', get: (i) => i.key, href: (i) => i.url },
      { label: 'Title', get: (i) => i.title },
      { label: 'Type', get: (i) => i.issueTypeName || i.type },
      { label: 'Status', get: (i) => i.statusName || i.status },
      { label: 'Priority', get: (i) => i.priorityName || i.priority },
      { label: 'Time logged', get: (i) => (i.timeSpentSeconds ? formatSpent(i.timeSpentSeconds) : '0h') },
      { label: 'Updated', get: (i) => i.updated || '' },
    ];
    exportReport(
      issues,
      cols,
      {
        report: `My Work — ${me.name}`,
        scope: isOpen ? 'Open — to do + in progress + blocked only' : 'All — every ticket, every status',
        range: rangeLabel(range),
      },
      `my-report-${me.name.replace(/\s+/g, '-')}_${scope}_${rangeSlug(range)}_${new Date().toISOString().slice(0, 10)}`,
      format
    );
  };

  return (
    <div className="page">
      <ConnectBanner />
      <div className="page-header">
        <div>
          <h1>
            <i className="fa-solid fa-user" aria-hidden="true" /> My Work <span className="you-badge">you</span>
          </h1>
          <p className="page-sub">
            Your own Jira work — the account you're connected as
            {inTeam ? " (you're also on the Team list)" : ''}
            {rangeHint}. Your teammates' work is on the <strong>Team</strong> page.
          </p>
        </div>
        <div className="header-controls">
          <div className="scope-toggle" role="group" aria-label="Scope">
            <button
              className={isOpen ? 'active' : ''}
              onClick={() => setScope('open')}
              title="Active issues only"
            >
              Open work
            </button>
            <button
              className={!isOpen ? 'active' : ''}
              onClick={() => setScope('all')}
              title="Every issue ever assigned to you (incl. done)"
            >
              All time
            </button>
          </div>
          <DateRangePicker value={range} onChange={setRange} />
          <ExportMenu primary onSelect={handleExport} disabled={!stats} />
        </div>
      </div>

      {error && <div className="form-error" style={{ marginBottom: 16 }}><i className="fa-solid fa-triangle-exclamation" aria-hidden="true" /> {error}</div>}

      {/* ---- Who is this report for ---- */}
      <div className="panel my-report-card">
        <div className="my-report-body">
          <div className="cell-person">
            <Avatar name={me.name} color={color} size={44} />
            <div>
              <div className="cell-name">
                {me.name} <span className="you-badge">you</span>
              </div>
              <div className="cell-role">{me.email || '—'}</div>
            </div>
          </div>
          {loadingData && !stats ? (
            <div className="page-loading">Loading your issues from Jira…</div>
          ) : stats ? (
            <div className="my-report-stats">
              <span className="chip chip-task" title={isOpen ? 'Open tasks' : 'All tasks'}>
                {isOpen ? stats.tasks.open : stats.tasks.total} {isOpen ? 'open tasks' : 'tasks'}
              </span>
              <span
                className={
                  (isOpen ? stats.bugs.open : stats.bugs.total) > 0
                    ? 'chip chip-bug'
                    : 'chip chip-zero'
                }
                title={isOpen ? 'Open bugs' : 'All bugs'}
              >
                {isOpen ? stats.bugs.open : stats.bugs.total} {isOpen ? 'open bugs' : 'bugs'}
              </span>
              <span className="chip chip-open" title="In progress">
                {inProgress} in progress
              </span>
              <span className="chip chip-zero" title="To do">
                {todo} to do
              </span>
              {blocked > 0 && (
                <span className="chip chip-blocked" title="Blocked — stuck, needs unblocking">
                  {blocked} blocked
                </span>
              )}
              <span className="chip chip-task" title="Done">
                {done} done
              </span>
              {declined > 0 && (
                <span
                  className="chip chip-declined"
                  title="Declined / rejected / cancelled — not counted as done or open"
                >
                  {declined} declined
                </span>
              )}
            </div>
          ) : null}
        </div>
      </div>

      {/* ---- Charts ---- */}
      {stats && (bugStatuses.length > 0 || issues.length > 0) && (
        <div className="chart-row">
          {bugStatuses.length > 0 && (
            <div className="panel chart-card">
              <div className="panel-header">
                <h2><i className="fa-solid fa-bug" aria-hidden="true" /> My bugs by status</h2>
                <span className="panel-hint">every bug assigned to you{rangeHint}</span>
              </div>
              <div className="chart-body">
                <Donut
                  segments={bugStatuses.map((s) => ({
                    label: s.name,
                    value: s.count,
                    color: BUCKET_COLORS[s.bucket] || '#64748b',
                  }))}
                  centerLabel="bugs"
                />
                <Legend
                  items={bugStatuses.map((s) => ({
                    label: s.name,
                    value: s.count,
                    color: BUCKET_COLORS[s.bucket] || '#64748b',
                  }))}
                />
              </div>
            </div>
          )}
          <div className="panel chart-card">
            <div className="panel-header">
              <h2><i className="fa-solid fa-chart-pie" aria-hidden="true" /> My work status</h2>
              <span className="panel-hint">To Do / In Progress / Blocked / Done</span>
            </div>
            <div className="chart-body">
              <HBars
                rows={[
                  {
                    label: 'All my issues',
                    value: issues.length,
                    segments: [
                      { value: todo, color: BUCKET_COLORS.todo, title: `To Do: ${todo}` },
                      {
                        value: inProgress,
                        color: BUCKET_COLORS.in_progress,
                        title: `In Progress: ${inProgress}`,
                      },
                      ...(blocked > 0
                        ? [
                            {
                              value: blocked,
                              color: BUCKET_COLORS.blocked,
                              title: `Blocked: ${blocked}`,
                            },
                          ]
                        : []),
                      { value: done, color: BUCKET_COLORS.done, title: `Done: ${done}` },
                      ...(declined > 0
                        ? [
                            {
                              value: declined,
                              color: BUCKET_COLORS.declined,
                              title: `Declined: ${declined}`,
                            },
                          ]
                        : []),
                    ],
                  },
                ]}
              />
              <Legend
                items={[
                  { label: BUCKET_LABELS.todo, value: todo, color: BUCKET_COLORS.todo },
                  {
                    label: BUCKET_LABELS.in_progress,
                    value: inProgress,
                    color: BUCKET_COLORS.in_progress,
                  },
                  ...(blocked > 0
                    ? [
                        {
                          label: BUCKET_LABELS.blocked,
                          value: blocked,
                          color: BUCKET_COLORS.blocked,
                        },
                      ]
                    : []),
                  { label: BUCKET_LABELS.done, value: done, color: BUCKET_COLORS.done },
                  ...(declined > 0
                    ? [
                        {
                          label: BUCKET_LABELS.declined,
                          value: declined,
                          color: BUCKET_COLORS.declined,
                        },
                      ]
                    : []),
                ]}
              />
            </div>
          </div>
        </div>
      )}

      {/* ---- Full issue list ---- */}
      <div className="panel">
        <div className="panel-header my-issues-header">
          <div>
            <h2>My Issues</h2>
            <span className="panel-hint">
              {isOpen ? 'Open' : 'All'} issues assigned to you{rangeHint} — click to open in Jira
            </span>
          </div>
          <div className="view-toggle" role="tablist" aria-label="Filter by status">
            {[
              { id: 'all', label: 'All', count: issues.length },
              { id: 'todo', label: 'To Do', count: todo },
              { id: 'in_progress', label: 'In Progress', count: inProgress },
              { id: 'blocked', label: 'Blocked', count: blocked },
              { id: 'done', label: 'Done', count: done },
              { id: 'declined', label: 'Declined', count: declined },
            ].map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={statusFilter === t.id}
                className={statusFilter === t.id ? 'active' : ''}
                onClick={() => setStatusFilter(t.id)}
              >
                {t.label} <span className="tab-count">{t.count}</span>
              </button>
            ))}
          </div>
        </div>
        {loadingData && !data ? (
          <div className="page-loading">Loading your issues…</div>
        ) : filteredIssues.length === 0 ? (
          <div className="empty">
            {issues.length === 0
              ? isOpen
                ? 'No open issues assigned to you.'
                : 'No issues in this range.'
              : 'No issues in this status. Try switching to "All time" at the top if you want to see Done or Declined tasks.'}
          </div>
        ) : (
          <div className="modal-issue-list my-issues-list">
            {filteredIssues.map((issue) => {
              const spent = issue.timeSpentSeconds || 0;
              const est = issue.timeEstimateSeconds || 0;
              const pct = est > 0 ? Math.min(100, Math.round((spent / est) * 100)) : 0;
              const over = est > 0 && spent > est;
              return (
                <a
                  className="modal-issue"
                  href={issue.url}
                  target="_blank"
                  rel="noreferrer"
                  key={issue.id}
                >
                  <TypeBadge type={issue.type} />
                  <span className="modal-issue-key">{issue.key}</span>
                  <span className="modal-issue-title">{issue.title}</span>
                  <span className="modal-issue-right">
                    <span
                      className={`issue-timetrack${spent === 0 && est === 0 ? ' empty' : ''}${over ? ' over' : ''}`}
                      title={
                        est > 0
                          ? `Time tracking: ${formatSpent(spent)} logged / ${formatSpent(est)} estimated`
                          : spent > 0
                            ? `Time logged: ${formatSpent(spent)}`
                            : 'No time logged'
                      }
                    >
                      <i className="fa-regular fa-clock" aria-hidden="true" />
                      <span>
                        {spent > 0 ? formatSpent(spent) : '0h'}
                        {est > 0 ? ` / ${formatSpent(est)}` : ''}
                      </span>
                      {est > 0 && (
                        <span className="issue-timetrack-bar">
                          <span style={{ width: `${pct}%` }} />
                        </span>
                      )}
                    </span>
                    {issue.statusName && (
                      <span className="modal-issue-status">● {issue.statusName}</span>
                    )}
                    <PriorityBadge priority={issue.priority} />
                    <StatusBadge status={issue.status} />
                    {issue.updated && (
                      <span className="modal-issue-updated">{formatDate(issue.updated)}</span>
                    )}
                  </span>
                </a>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
