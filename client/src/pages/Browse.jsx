import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useJira, useTeam } from '../App.jsx';
import { teamApi } from '../teamApi.js';
import { jiraApi } from '../jiraApi.js';
import Avatar from '../components/Avatar.jsx';
import ConnectBanner from '../components/ConnectBanner.jsx';
import SetupInstructions from '../components/SetupInstructions.jsx';
import { StatusBadge, PriorityBadge, TypeBadge, STATUS_META, PRIORITY_META } from '../components/Badges.jsx';
import { colorFor, formatDate } from '../utils.js';

const DISPLAY_LIMIT = 300;

// Client-side "updated within" filters (days; 0 = any time).
const UPDATED_OPTIONS = [
  { v: 0, label: 'Any time' },
  { v: 7, label: 'Last 7d' },
  { v: 30, label: 'Last 30d' },
  { v: 90, label: 'Last 90d' },
];

/**
 * Browse — the merged board + issue browser.
 *
 * Shows the open issues on each board where YOUR team has work. "My team
 * only" is on by default so you never see the whole company. Read-only:
 * click an issue to open it in Jira.
 */
export default function Browse() {
  const { status, loading } = useJira();
  const { team } = useTeam();
  const [searchParams] = useSearchParams();
  const [boards, setBoards] = useState(null);
  const [boardId, setBoardId] = useState('');
  const [issues, setIssues] = useState([]);
  const [loadingIssues, setLoadingIssues] = useState(false);
  const [error, setError] = useState(null);
  const [filters, setFilters] = useState({
    search: '',
    assignee: '',
    type: '',
    status: '',
    priority: '',
  });
  const [updatedWithin, setUpdatedWithin] = useState(0);
  const [teamOnly, setTeamOnly] = useState(true);

  const connected = status?.connected;
  const teamIds = useMemo(() => new Set(team.map((t) => t.accountId)), [team]);

  // Only boards where your team has open work ("my assigned boards").
  useEffect(() => {
    if (!connected) return;
    teamApi
      .teamBoards()
      .then((bs) => {
        setBoards(bs);
        const wanted = searchParams.get('board');
        setBoardId(bs.find((b) => b.id === wanted)?.id || bs[0]?.id || '');
      })
      .catch((err) => setError(err.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, team]);

  useEffect(() => {
    if (!boardId) return;
    setLoadingIssues(true);
    jiraApi
      .boardIssues(boardId, 'open')
      .then(setIssues)
      .catch((err) => setError(err.message))
      .finally(() => setLoadingIssues(false));
  }, [boardId]);

  const setFilter = (key, value) => setFilters((f) => ({ ...f, [key]: value }));
  const clearFilters = () => {
    setFilters({ search: '', assignee: '', type: '', status: '', priority: '' });
    setUpdatedWithin(0);
  };

  // Assignee options for the filter dropdown: team members first, then others.
  const assigneeOptions = useMemo(() => {
    const map = new Map();
    for (const i of issues) if (i.assignee) map.set(i.teammateId, i.assignee.name);
    return [...map.entries()]
      .map(([id, name]) => ({ id, name, isTeam: teamIds.has(id) }))
      .sort((a, b) => Number(b.isTeam) - Number(a.isTeam) || a.name.localeCompare(b.name));
  }, [issues, teamIds]);

  const filtered = useMemo(() => {
    let rows = issues;
    if (updatedWithin > 0) {
      const cutoff = Date.now() - updatedWithin * 24 * 60 * 60 * 1000;
      rows = rows.filter((i) => (i.updated ? new Date(i.updated).getTime() >= cutoff : true));
    }
    if (teamOnly) rows = rows.filter((i) => teamIds.has(i.teammateId));
    if (filters.assignee) rows = rows.filter((i) => i.teammateId === filters.assignee);
    const q = filters.search.trim().toLowerCase();
    if (q) {
      rows = rows.filter(
        (i) =>
          (i.title || '').toLowerCase().includes(q) || (i.key || '').toLowerCase().includes(q)
      );
    }
    if (filters.type) rows = rows.filter((i) => i.type === filters.type);
    if (filters.status) rows = rows.filter((i) => i.status === filters.status);
    if (filters.priority) rows = rows.filter((i) => i.priority === filters.priority);
    return rows;
  }, [issues, filters, teamOnly, teamIds, updatedWithin]);

  if (loading) return <div className="page-loading">Checking Jira connection…</div>;
  if (!status?.configured || !connected) return <SetupInstructions status={status} />;
  if (error && !boards) return <div className="page"><div className="empty panel"><i className="fa-solid fa-triangle-exclamation" aria-hidden="true" /> {error}</div></div>;
  if (!boards) return <div className="page-loading">Loading boards…</div>;

  if (team.length === 0) {
    return (
      <div className="page">
        <ConnectBanner />
        <div className="panel onboarding">
          <div className="onboarding-icon"><i className="fa-solid fa-magnifying-glass" aria-hidden="true" /></div>
          <h2>No team selected</h2>
          <p>
            This browser only shows boards where <strong>your</strong> teammates have open work.
            Add your teammates on the <strong>Team</strong> page first.
          </p>
          <Link className="btn btn-primary" to="/team">
            + Add your team
          </Link>
        </div>
      </div>
    );
  }

  if (boards.length === 0) {
    return (
      <div className="page">
        <ConnectBanner />
        <div className="panel onboarding">
          <div className="onboarding-icon"><i className="fa-solid fa-magnifying-glass" aria-hidden="true" /></div>
          <h2>No boards with your team's work</h2>
          <p>
            None of your teammates' open issues live on a board right now — they may be in
            projects outside boards. Their work still counts on the Dashboard page and Team page.
          </p>
          <Link className="btn btn-primary" to="/">
            <i className="fa-solid fa-arrow-left" aria-hidden="true" /> Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  const currentBoard = boards.find((b) => b.id === boardId);
  const openTasks = issues.filter((i) => i.type !== 'bug').length;
  const openBugs = issues.filter((i) => i.type === 'bug').length;
  const bugCount = filtered.filter((i) => i.type === 'bug').length;
  const shown = filtered.slice(0, DISPLAY_LIMIT);

  return (
    <div className="page">
      <ConnectBanner />
      <div className="page-header">
        <div>
          <h1><i className="fa-solid fa-magnifying-glass" aria-hidden="true" /> Browse</h1>
          <p className="page-sub">
            Look through the open tasks and bugs on your team's boards. Read-only — click an
            issue to open it in Jira. “My team only” is on by default.
          </p>
        </div>
      </div>

      <div className="board-picker">
        <label className="board-picker-label">Board</label>
        <select className="select board-picker-select" value={boardId} onChange={(e) => setBoardId(e.target.value)}>
          {boards.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name} {b.projectKey ? `(${b.projectKey})` : ''}
            </option>
          ))}
        </select>
        {currentBoard && (
          <span className="board-picker-meta">
            {currentBoard.type === 'kanban' ? 'Kanban' : currentBoard.type === 'scrum' ? 'Scrum' : currentBoard.type}
            {' · '}{openTasks} open tasks · {openBugs} open bugs
          </span>
        )}
      </div>

      <div className="filter-bar">
        <input
          className="input search"
          placeholder="Search title or key…"
          value={filters.search}
          onChange={(e) => setFilter('search', e.target.value)}
        />
        <select
          className="select"
          value={updatedWithin}
          onChange={(e) => setUpdatedWithin(Number(e.target.value))}
          title="Filter by last-updated date"
        >
          {UPDATED_OPTIONS.map((o) => (
            <option key={o.v} value={o.v}>
              {o.label}
            </option>
          ))}
        </select>
        <label className="team-toggle" title="Show only issues assigned to your team">
          <input type="checkbox" checked={teamOnly} onChange={(e) => setTeamOnly(e.target.checked)} />
          My team only
        </label>
        <select className="select" value={filters.assignee} onChange={(e) => setFilter('assignee', e.target.value)}>
          <option value="">All assignees</option>
          {assigneeOptions.map((a) => (
            <option key={a.id} value={a.id}>
              {a.isTeam ? '★ ' : ''}{a.name}
            </option>
          ))}
        </select>
        <select className="select" value={filters.type} onChange={(e) => setFilter('type', e.target.value)}>
          <option value="">All types</option>
          <option value="task">Tasks</option>
          <option value="bug">Bugs</option>
        </select>
        <select className="select" value={filters.status} onChange={(e) => setFilter('status', e.target.value)}>
          <option value="">All statuses</option>
          {Object.entries(STATUS_META).map(([k, v]) => (
            <option key={k} value={k}>{v.label}</option>
          ))}
        </select>
        <select className="select" value={filters.priority} onChange={(e) => setFilter('priority', e.target.value)}>
          <option value="">All priorities</option>
          {Object.entries(PRIORITY_META).map(([k, v]) => (
            <option key={k} value={k}>{v.label}</option>
          ))}
        </select>
        <button className="btn btn-ghost" onClick={clearFilters}>Clear</button>
      </div>

      <div className="result-summary">
        {teamOnly && <span className="result-badge">My team</span>}
        Showing <strong>{filtered.length}</strong> open issue{filtered.length === 1 ? '' : 's'}
        {bugCount > 0 ? ` · ${bugCount} bug${bugCount === 1 ? '' : 's'}` : ''}
        {filtered.length > DISPLAY_LIMIT ? ` (first ${DISPLAY_LIMIT} shown)` : ''}
      </div>

      {loadingIssues ? (
        <div className="page-loading">Loading issues…</div>
      ) : filtered.length === 0 ? (
        <div className="empty panel">
          {teamOnly
            ? 'No open issues from your team on this board (with the current filters).'
            : 'No open issues match your filters on this board.'}
        </div>
      ) : (
        <div className="task-list">
          {shown.map((issue) => {
            const color = issue.teammateId ? colorFor(issue.teammateId) : '#94a3b8';
            const isTeamMember = issue.teammateId && teamIds.has(issue.teammateId);
            return (
              <div className={`task-card${issue.type === 'bug' ? ' is-bug' : ''}`} key={issue.id}>
                <div className="task-main">
                  <div className="task-title-row">
                    <TypeBadge type={issue.type} />
                    <a className="task-key" href={issue.url} target="_blank" rel="noreferrer" title="Open in Jira">
                      {issue.key}
                    </a>
                    <a className="task-title task-link" href={issue.url} target="_blank" rel="noreferrer">
                      {issue.title}
                    </a>
                  </div>
                  <div className="task-meta">
                    {issue.assignee ? (
                      <span className={`task-person${isTeamMember ? ' is-team' : ''}`}>
                        <Avatar name={issue.assignee.name} color={color} size={20} />
                        {issue.assignee.name}
                        {isTeamMember && <span className="team-tag">team</span>}
                      </span>
                    ) : (
                      <span className="task-person muted">Unassigned</span>
                    )}
                    {issue.statusName && <span className="task-status">● {issue.statusName}</span>}
                    {issue.dueDate && <span className="task-due"><i className="fa-solid fa-calendar-day" aria-hidden="true" /> {formatDate(issue.dueDate)}</span>}
                  </div>
                </div>
                <div className="task-controls">
                  <PriorityBadge priority={issue.priority} />
                  <StatusBadge status={issue.status} />
                  <a className="icon-btn" href={issue.url} target="_blank" rel="noreferrer" title="Open in Jira"><i className="fa-solid fa-arrow-up-right-from-square" aria-hidden="true" /></a>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
