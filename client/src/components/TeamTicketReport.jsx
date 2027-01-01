import React, { useCallback, useEffect, useState } from 'react';
import { useJira, useMemberFilter } from '../App.jsx';
import { teamApi } from '../teamApi.js';
import Avatar from './Avatar.jsx';
import ExportMenu from './ExportMenu.jsx';
import { exportReport } from '../exporters.js';
import { StatusBadge, PriorityBadge, TypeBadge } from './Badges.jsx';
import {
  colorFor,
  formatDate,
  rangeLabel,
  rangeSlug,
} from '../utils.js';

/**
 * Ticket Report — the Team page's group-wise ticket list: every ticket
 * (tasks, bugs, blocked, done, …) assigned to each teammate, grouped per
 * person under a header row with that person's counts.
 *
 * It follows the page-level filters automatically: the date range is passed
 * in as a prop (applied server-side via JQL) and the shared 👥 member
 * filter narrows the groups. Groups can be collapsed; the Export menu
 * renders the same rows as Excel (.xlsx) or PDF.
 *
 * @param {{ range: { days?: number, from?: string, to?: string } }} props
 */
export default function TeamTicketReport({ range }) {
  const { status } = useJira();
  const memberFilter = useMemberFilter();
  // 'all' matches the Team page's stats scope; 'open' shows active work only.
  const [scope, setScope] = useState('all');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  // AccountIds of collapsed member groups (default: everything expanded).
  const [collapsed, setCollapsed] = useState(() => new Set());

  const connected = status?.connected;

  const load = useCallback(() => {
    if (!connected) return;
    setLoading(true);
    teamApi
      .report(scope, range)
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [connected, scope, range]);

  useEffect(() => {
    load();
  }, [load]);

  // The global ↻ Refresh button reloads this panel too.
  useEffect(() => {
    const onRefresh = () => load();
    window.addEventListener('jira-refresh', onRefresh);
    return () => window.removeEventListener('jira-refresh', onRefresh);
  }, [load]);

  const toggleCollapsed = (accountId) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(accountId)) next.delete(accountId);
      else next.add(accountId);
      return next;
    });
  };

  if (!connected) return null;

  const allGroups = data?.members ?? [];
  // The shared member filter narrows the groups, same as the rest of the page.
  const groups = allGroups.filter((m) => memberFilter.isShown(m.accountId));
  const isFiltering = memberFilter.mode !== 'all';

  const issueCount = groups.reduce((a, m) => a + m.issues.length, 0);

  const handleExport = (format) => {
    if (issueCount === 0) return;
    // Grouped layout — same as the table on screen: each teammate gets ONE
    // header row (name + their counts), and their tickets sit below it.
    const grouped = [];
    for (const m of groups) {
      if (m.issues.length === 0) continue;
      const st = m.stats;
      const total = st.tasks.total + st.bugs.total;
      const blocked = st.tasks.blocked + st.bugs.blocked;
      const open = st.tasks.open + st.bugs.open;
      const done = st.tasks.done + st.bugs.done;
      const declined = st.tasks.declined + st.bugs.declined;
      grouped.push({
        _group: true,
        label: `${m.name} — ${total} tickets · ${st.tasks.total} tasks · ${st.bugs.total} bugs · ${blocked} blocked · ${open} open · ${done} done${
          declined > 0 ? ` · ${declined} declined` : ''
        }`,
      });
      for (const issue of m.issues) grouped.push({ member: m, issue });
    }
    const cols = [
      // The ticket key is the clickable link — it opens the issue in Jira
      // from both the Excel and the PDF export. The teammate is the group
      // header row, not a repeated column.
      { label: 'Ticket', get: (r) => r.issue.key, href: (r) => r.issue.url },
      { label: 'Title', get: (r) => r.issue.title },
      { label: 'Type', get: (r) => r.issue.issueTypeName || r.issue.type },
      { label: 'Status', get: (r) => r.issue.statusName || r.issue.status },
      { label: 'Priority', get: (r) => r.issue.priorityName || r.issue.priority },
      { label: 'Project', get: (r) => r.issue.projectName || r.issue.projectKey || '' },
      { label: 'Updated', get: (r) => r.issue.updated || '' },
    ];
    exportReport(
      grouped,
      cols,
      {
        report: 'Team ticket report — every ticket, grouped by teammate',
        scope:
          scope === 'open'
            ? 'Open — active tickets only (to do + in progress + blocked)'
            : 'All — every ticket, every status',
        range: rangeLabel(range),
        members: isFiltering ? groups.map((m) => m.name).join(', ') : '',
      },
      `team-ticket-report_${scope}_${rangeSlug(range)}_${new Date().toISOString().slice(0, 10)}`,
      format
    );
  };

  return (
    <div className="panel ticket-report-panel">
      <div className="panel-header">
        <h2>
          <i className="fa-solid fa-table-list" aria-hidden="true" /> Ticket Report
        </h2>
        <div className="panel-header-actions">
          <span className="panel-hint">
            Every ticket, grouped by teammate · follows the date &amp; member filters
          </span>
          <div className="scope-toggle scope-toggle-sm" role="group" aria-label="Report scope">
            <button
              type="button"
              className={scope === 'open' ? 'active' : ''}
              onClick={() => setScope('open')}
              title="Active tickets only (to do + in progress + blocked)"
            >
              Open
            </button>
            <button
              type="button"
              className={scope === 'all' ? 'active' : ''}
              onClick={() => setScope('all')}
              title="Every ticket, every status (matches the Team table above)"
            >
              All
            </button>
          </div>
          <ExportMenu small onSelect={handleExport} disabled={issueCount === 0} />
        </div>
      </div>

      {loading && !data ? (
        <div className="page-loading">Loading team tickets from Jira…</div>
      ) : error ? (
        <div className="empty">
          <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" /> {error}
        </div>
      ) : groups.length === 0 ? (
        <div className="empty">
          <i className="fa-solid fa-users" aria-hidden="true" />{' '}
          {isFiltering
            ? 'No members selected — pick teammates in the member filter above.'
            : 'Add teammates to see their tickets here.'}
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table ticket-report">
            <thead>
              <tr>
                <th style={{ width: '110px' }}>Ticket</th>
                <th>Title</th>
                <th style={{ width: '100px' }}>Type</th>
                <th style={{ width: '170px' }}>Status</th>
                <th style={{ width: '100px' }}>Priority</th>
                <th style={{ width: '140px' }}>Project</th>
                <th style={{ width: '110px' }}>Updated</th>
              </tr>
            </thead>
            {groups.map((m) => {
              const color = colorFor(m.accountId);
              const isCollapsed = collapsed.has(m.accountId);
              const st = m.stats;
              const total = st.tasks.total + st.bugs.total;
              const blocked = st.tasks.blocked + st.bugs.blocked;
              return (
                <tbody key={m.accountId}>
                  <tr className="report-group-row" onClick={() => toggleCollapsed(m.accountId)}>
                    <td colSpan={7}>
                      <div className="report-group-head">
                        <i
                          className={`fa-solid fa-chevron-${isCollapsed ? 'right' : 'down'} report-group-caret`}
                          aria-hidden="true"
                        />
                        <Avatar name={m.name} color={color} size={28} />
                        <span className="report-group-name">
                          {m.name}
                          {m.isMe && <span className="chip chip-you">you</span>}
                        </span>
                        <span className="report-group-chips">
                          <span className="chip chip-task" title="All tickets (tasks + bugs)">
                            {total} tickets
                          </span>
                          <span className="chip chip-task" title="Tasks">
                            {st.tasks.total} tasks
                          </span>
                          <span
                            className={st.bugs.total > 0 ? 'chip chip-bug' : 'chip chip-zero'}
                            title="Bugs"
                          >
                            {st.bugs.total} bugs
                          </span>
                          <span
                            className={blocked > 0 ? 'chip chip-blocked' : 'chip chip-zero'}
                            title="Blocked — stuck, needs unblocking"
                          >
                            {blocked} blocked
                          </span>
                          <span className="chip chip-open" title="Open work">
                            {st.tasks.open + st.bugs.open} open
                          </span>
                          <span
                            className={st.tasks.done + st.bugs.done > 0 ? 'chip chip-done' : 'chip chip-zero'}
                            title="Done"
                          >
                            {st.tasks.done + st.bugs.done} done
                          </span>
                          {st.tasks.declined + st.bugs.declined > 0 && (
                            <span className="chip chip-declined" title="Declined / rejected / cancelled">
                              {st.tasks.declined + st.bugs.declined} declined
                            </span>
                          )}
                        </span>
                        {m.error && (
                          <span className="team-card-error" title={m.error}>
                            <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" /> tickets unavailable
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                  {!isCollapsed &&
                    (m.issues.length === 0 ? (
                      <tr className="report-empty-row">
                        <td colSpan={7}>
                          {scope === 'open'
                            ? 'No open tickets for this teammate.'
                            : 'No tickets in this range.'}
                        </td>
                      </tr>
                    ) : (
                      m.issues.map((issue) => (
                        <tr key={issue.id} className="report-ticket-row">
                          <td>
                            <a
                              className="report-ticket-key"
                              href={issue.url}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {issue.key}
                            </a>
                          </td>
                          <td className="report-ticket-title" title={issue.title}>
                            {issue.title}
                          </td>
                          <td>
                            <TypeBadge type={issue.type} />
                          </td>
                          <td>
                            <span className="report-ticket-status">
                              <StatusBadge status={issue.status} />
                              {issue.statusName && (
                                <span className="report-ticket-status-name">{issue.statusName}</span>
                              )}
                            </span>
                          </td>
                          <td>
                            <PriorityBadge priority={issue.priority} />
                          </td>
                          <td className="report-ticket-project">
                            {issue.projectName || issue.projectKey || '—'}
                          </td>
                          <td className="report-ticket-updated">
                            {issue.updated ? formatDate(issue.updated) : '—'}
                          </td>
                        </tr>
                      ))
                    ))}
                </tbody>
              );
            })}
          </table>
        </div>
      )}
    </div>
  );
}
