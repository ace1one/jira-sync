import React, { useEffect, useMemo, useState } from 'react';
import { jiraApi } from '../jiraApi.js';
import Avatar from './Avatar.jsx';
import Modal from './Modal.jsx';
import { StatusBadge, PriorityBadge, TypeBadge } from './Badges.jsx';
import { Donut, HBars, Legend, BUCKET_COLORS, BUCKET_LABELS } from './Charts.jsx';
import DateRangePicker from './DateRangePicker.jsx';
import ExportMenu from './ExportMenu.jsx';
import { exportReport } from '../exporters.js';
import {
  colorFor,
  formatDate,
  DEFAULT_RANGE,
  isDefaultRange,
  rangeLabel,
  rangeSlug,
} from '../utils.js';

/**
 * Personal report for one teammate — wide modal so tickets are easy to read.
 * Open/All scope + date range (presets or custom from/to) + bug charts + export.
 * @param {{ user: { accountId?: string, id?: string, name: string, email?: string }, onClose: () => void }} props
 */
export default function UserReportModal({ user, onClose }) {
  const [issues, setIssues] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  // Default to "All" so the numbers match the Team table the user clicked from.
  const [scope, setScope] = useState('all');
  const [range, setRange] = useState(DEFAULT_RANGE);

  const accountId = user?.accountId || user?.id;

  useEffect(() => {
    if (!accountId) return;
    setLoading(true);
    setIssues(null);
    setError(null);
    jiraApi
      .userIssues(accountId, scope, range)
      .then(setIssues)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [accountId, scope, range]);

  // The server already applies the date range, so every issue is visible.
  const visibleIssues = issues;

  // Bug counts by raw Jira status (e.g. "Ready for Test", "Done").
  const bugStatuses = useMemo(() => {
    if (!visibleIssues) return [];
    const map = new Map();
    for (const i of visibleIssues) {
      if (i.type !== 'bug') continue;
      const name = i.statusName || i.status;
      if (!map.has(name)) map.set(name, { name, count: 0, bucket: i.status });
      map.get(name).count++;
    }
    return [...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [visibleIssues]);

  const handleExport = (format) => {
    if (!visibleIssues || !user) return;
    const cols = [
      // The ticket key is the clickable link — it opens the issue in Jira
      // from both the Excel and the PDF export.
      { label: 'Ticket', get: (i) => i.key, href: (i) => i.url },
      { label: 'Title', get: (i) => i.title },
      { label: 'Type', get: (i) => i.issueTypeName || i.type },
      { label: 'Status', get: (i) => i.statusName || i.status },
      { label: 'Priority', get: (i) => i.priorityName || i.priority },
      { label: 'Updated', get: (i) => i.updated || '' },
    ];
    exportReport(
      visibleIssues,
      cols,
      {
        report: `${user.name} — personal report`,
        scope: isOpenScope
          ? 'Open — to do + in progress + blocked only'
          : 'All — every ticket, every status',
        range: rangeLabel(range),
      },
      `${user.name.replace(/\s+/g, '-')}-report_${scope}_${rangeSlug(range)}_${new Date().toISOString().slice(0, 10)}`,
      format
    );
  };

  const stats = visibleIssues
    ? {
        tasks: visibleIssues.filter((i) => i.type === 'task').length,
        bugs: visibleIssues.filter((i) => i.type === 'bug').length,
        openBugs: visibleIssues.filter(
          (i) => i.type === 'bug' && i.status !== 'done' && i.status !== 'declined'
        ).length,
        inProgress: visibleIssues.filter((i) => i.status === 'in_progress').length,
        todo: visibleIssues.filter((i) => i.status === 'todo').length,
        blocked: visibleIssues.filter((i) => i.status === 'blocked').length,
        done: visibleIssues.filter((i) => i.status === 'done').length,
        declined: visibleIssues.filter((i) => i.status === 'declined').length,
      }
    : null;

  const isOpenScope = scope === 'open';

  return (
    <Modal
      open={!!user}
      size="wide"
      title={user ? `${user.name} — personal report` : ''}
      onClose={onClose}
    >
      {user && (
        <div className="user-report">
          <div className="user-report-head">
            <div className="user-report-id">
              <Avatar name={user.name} color={colorFor(accountId)} size={40} />
              <div>
                <div className="user-report-name">{user.name}</div>
                <div className="user-report-email">{user.email || '—'}</div>
              </div>
            </div>
            <div className="user-report-actions">
              <div className="scope-toggle scope-toggle-sm" role="group" aria-label="Scope">
                <button
                  className={isOpenScope ? 'active' : ''}
                  onClick={() => setScope('open')}
                  title="Active issues only"
                >
                  Open
                </button>
                <button
                  className={!isOpenScope ? 'active' : ''}
                  onClick={() => setScope('all')}
                  title="Every issue ever assigned (incl. done / ready for test)"
                >
                  All
                </button>
              </div>
              <DateRangePicker compact value={range} onChange={setRange} />
              <ExportMenu small onSelect={handleExport} disabled={!visibleIssues} />
            </div>
          </div>

          {loading ? (
            <div className="page-loading">Loading issues…</div>
          ) : error ? (
            <div className="empty"><i className="fa-solid fa-triangle-exclamation" aria-hidden="true" /> {error}</div>
          ) : !visibleIssues ? null : (
            <>
              <div className="user-stats">
                <div className="user-stat">
                  <span className="user-stat-num">{visibleIssues.length}</span>
                  <span
                    className="user-stat-label"
                    title={
                      isOpenScope
                        ? 'Open tickets (to do + in progress + blocked) — same as the table "Open" column'
                        : 'All tickets (tasks + bugs) — same as the table "Assigned" column'
                    }
                  >
                    {isOpenScope ? 'Open' : 'Assigned'}
                  </span>
                </div>
                <div className="user-stat"><span className="user-stat-num">{stats.tasks}</span><span className="user-stat-label">{isOpenScope ? 'Open Tasks' : 'Total Tasks'}</span></div>
                <div className="user-stat"><span className="user-stat-num">{stats.bugs}</span><span className="user-stat-label">{isOpenScope ? 'Open Bugs' : 'Total Bugs'}</span></div>
                <div className="user-stat"><span className="user-stat-num">{stats.inProgress}</span><span className="user-stat-label">In Progress</span></div>
                <div className="user-stat"><span className="user-stat-num">{stats.todo}</span><span className="user-stat-label">To Do</span></div>
                {stats.blocked > 0 && (
                  <div className="user-stat">
                    <span className="user-stat-num blocked">{stats.blocked}</span>
                    <span className="user-stat-label" title="Blocked — stuck, needs unblocking">Blocked</span>
                  </div>
                )}
                <div className="user-stat"><span className="user-stat-num">{stats.done}</span><span className="user-stat-label">Done</span></div>
                {stats.declined > 0 && (
                  <div className="user-stat">
                    <span className="user-stat-num declined">{stats.declined}</span>
                    <span className="user-stat-label">Declined</span>
                  </div>
                )}
              </div>

              {/* Charts: bug status donut + status split bar */}
              {(bugStatuses.length > 0 || visibleIssues.length > 0) && (
                <div className="user-charts">
                  {bugStatuses.length > 0 && (
                    <div className="mini-chart">
                      <div className="mini-chart-title"><i className="fa-solid fa-bug" aria-hidden="true" /> Bugs by status</div>
                      <div className="mini-chart-body">
                        <Donut
                          size={110}
                          thickness={13}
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
                  <div className="mini-chart">
                    <div className="mini-chart-title"><i className="fa-solid fa-chart-pie" aria-hidden="true" /> Work status</div>
                    <div className="mini-chart-body">
                      <HBars
                            rows={[
                              {
                                label: 'All issues',
                                value: visibleIssues.length,
                                segments: [
                                  { value: stats.todo, color: BUCKET_COLORS.todo, title: `To Do: ${stats.todo}` },
                                  { value: stats.inProgress, color: BUCKET_COLORS.in_progress, title: `In Progress: ${stats.inProgress}` },
                                  ...(stats.blocked > 0
                                    ? [{ value: stats.blocked, color: BUCKET_COLORS.blocked, title: `Blocked: ${stats.blocked}` }]
                                    : []),
                                  { value: stats.done, color: BUCKET_COLORS.done, title: `Done: ${stats.done}` },
                                  ...(stats.declined > 0
                                    ? [{ value: stats.declined, color: BUCKET_COLORS.declined, title: `Declined: ${stats.declined}` }]
                                    : []),
                                ],
                              },
                            ]}
                          />
                          <Legend
                            items={[
                              { label: BUCKET_LABELS.todo, value: stats.todo, color: BUCKET_COLORS.todo },
                              { label: BUCKET_LABELS.in_progress, value: stats.inProgress, color: BUCKET_COLORS.in_progress },
                              ...(stats.blocked > 0
                                ? [{ label: BUCKET_LABELS.blocked, value: stats.blocked, color: BUCKET_COLORS.blocked }]
                                : []),
                              { label: BUCKET_LABELS.done, value: stats.done, color: BUCKET_COLORS.done },
                              ...(stats.declined > 0
                                ? [{ label: BUCKET_LABELS.declined, value: stats.declined, color: BUCKET_COLORS.declined }]
                                : []),
                            ]}
                          />
                    </div>
                  </div>
                </div>
              )}

              {visibleIssues.length === 0 ? (
                <div className="empty">
                  {isOpenScope ? 'No open issues.' : 'No issues in this range.'}
                </div>
              ) : (
                <div className="modal-issue-list">
                  {visibleIssues.map((issue) => (
                    <a className="modal-issue" href={issue.url} target="_blank" rel="noreferrer" key={issue.id}>
                      <TypeBadge type={issue.type} />
                      <span className="modal-issue-key">{issue.key}</span>
                      <span className="modal-issue-title">{issue.title}</span>
                      <span className="modal-issue-right">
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
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
