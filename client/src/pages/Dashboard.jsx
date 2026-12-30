import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useJira, useTeam, useMemberFilter } from '../App.jsx';
import { jiraApi } from '../jiraApi.js';
import { teamApi } from '../teamApi.js';
import StatCard from '../components/StatCard.jsx';
import Avatar from '../components/Avatar.jsx';
import ConnectBanner from '../components/ConnectBanner.jsx';
import StandupCard from '../components/StandupCard.jsx';
import SetupInstructions from '../components/SetupInstructions.jsx';
import { TypeBadge } from '../components/Badges.jsx';
import MemberMultiSelect from '../components/MemberMultiSelect.jsx';
import { buildColorMap, colorFor, formatDate, DEFAULT_RANGE } from '../utils.js';

/**
 * Dashboard — the single, plain-English overview for the whole circle.
 *
 * Everything a teammate needs at a glance, in this order:
 *   1. Key numbers
 *   2. My work (the logged-in user's open items)
 *   3. What each teammate is doing
 *   4. Needs attention (overdue + due soon)
 *   5. Recently finished
 *   6. Recent activity
 *
 * Each section loads independently, so the page fills in as data arrives and
 * one slow or failing section never blocks the others.
 */
export default function Dashboard() {
  const { status, loading } = useJira();
  const { team } = useTeam();
  const memberFilter = useMemberFilter();

  const [stats, setStats] = useState(null);
  const [my, setMy] = useState(null);
  const [insights, setInsights] = useState(null);
  const [activity, setActivity] = useState([]);

  const connected = status?.connected;
  const me = status?.user || null;
  const teamIds = useMemo(() => new Set(team.map((t) => t.accountId)), [team]);
  const myId = me?.accountId || null;

  const load = useCallback(() => {
    if (!connected) return;
    // Independent fetches — each updates its own state as it resolves.
    teamApi
      .stats('open', DEFAULT_RANGE, { me: true })
      .then(setStats)
      .catch(() => {});
    jiraApi.myReport('open').then(setMy).catch(() => {});
    jiraApi.teamInsights().then(setInsights).catch(() => {});
    jiraApi
      .activity({ days: 7 })
      .then(setActivity)
      .catch(() => {});
  }, [connected]);

  useEffect(() => {
    load();
    const onRefresh = () => load();
    window.addEventListener('jira-refresh', onRefresh);
    return () => window.removeEventListener('jira-refresh', onRefresh);
  }, [load, team]);

  // Memoized derived data — declared BEFORE any early return (Rules of Hooks).
  // Team table: you first, then by most active — limited to the selected
  // members (shared member filter; default: everyone).
  const teamRows = useMemo(() => {
    const ms = (stats?.members ?? []).filter((m) => memberFilter.isShown(m.accountId));
    return [...ms].sort((a, b) => {
      if (a.isMe !== b.isMe) return a.isMe ? -1 : 1;
      const act = (m) =>
        m.tasks.inProgress + m.bugs.inProgress + m.tasks.todo + m.bugs.todo + m.tasks.blocked + m.bugs.blocked;
      return act(b) - act(a);
    });
  }, [stats, memberFilter]);

  // Activity scoped to the circle (team + you).
  const circleIds = useMemo(() => new Set([...teamIds, ...(myId ? [myId] : [])]), [teamIds, myId]);
  const circleActivity = useMemo(
    () =>
      activity.filter(
        (a) => a.teammateId && circleIds.has(a.teammateId) && memberFilter.isShown(a.teammateId)
      ),
    [activity, circleIds, memberFilter]
  );

  if (loading) return <div className="page-loading">Checking Jira connection…</div>;
  if (!status?.configured || !connected) return <SetupInstructions status={status} />;

  const totals = stats?.totals;
  const myStats = my?.stats;
  const myOpen = myStats ? myStats.tasks.open + myStats.bugs.open : 0;
  // Insight lists follow the member filter too (issues carry teammateId).
  const inFilter = (list) =>
    memberFilter.mode === 'all'
      ? list
      : list.filter((i) => i.teammateId && memberFilter.ids.includes(i.teammateId));
  const recentlyCompleted = inFilter(insights?.recentlyCompleted ?? []);
  const overdue = inFilter(insights?.overdue ?? []);
  const dueSoon = inFilter(insights?.dueSoon ?? []);
  // Whole-circle sums from the (filtered) rows, used while a filter is active.
  const openTasksShown = teamRows.reduce((a, m) => a + m.tasks.open, 0);
  const openBugsShown = teamRows.reduce((a, m) => a + m.bugs.open, 0);

  return (
    <div className="page">
      <ConnectBanner />
      <div className="page-header">
        <div>
          <h1><i className="fa-solid fa-gauge-high" aria-hidden="true" /> Dashboard</h1>
          <p className="page-sub">
            Everything your circle needs at a glance — your work, your team's work, what's
            finished and what needs attention.
          </p>
        </div>
        <div className="header-controls">
          <MemberMultiSelect members={stats?.members ?? team} minWidth={200} />
        </div>
      </div>

      {/* ---- 0. Standup: what changed since your last visit ---- */}
      <StandupCard />

      {/* ---- 1. Key numbers ---- */}
      <div className="stat-grid">
        <StatCard
          label="My open work"
          value={myOpen}
          iconClass="fa-user"
          sub={myStats ? `${myStats.tasks.open} tasks · ${myStats.bugs.open} bugs` : undefined}
        />
        <StatCard
          label="Team open tasks"
          value={memberFilter.mode === 'all' ? (totals?.openTasks ?? '—') : openTasksShown}
          iconClass="fa-list-check"
        />
        <StatCard
          label="Team open bugs"
          value={memberFilter.mode === 'all' ? (totals?.openBugs ?? '—') : openBugsShown}
          iconClass="fa-bug"
        />
        <StatCard
          label="Finished recently"
          value={memberFilter.mode === 'all' ? (insights?.completedCount ?? '—') : recentlyCompleted.length}
          iconClass="fa-flag-checkered"
          sub="last 14 days"
        />
      </div>

      {/* ---- 2. My work ---- */}
      <div className="panel home-me">
        <div className="panel-header">
          <h2>
            <i className="fa-solid fa-user" aria-hidden="true" /> My work {me && <span className="you-badge">you</span>}
          </h2>
          <Link className="panel-link" to="/my-report">
            View my full report <i className="fa-solid fa-arrow-right" aria-hidden="true" />
          </Link>
        </div>
        <div className="home-me-body">
          {myStats ? (
            <>
              <div className="home-me-stat">
                <span className="home-me-num">{myStats.tasks.open}</span>
                <span className="home-me-label">open tasks</span>
              </div>
              <div className="home-me-stat">
                <span className="home-me-num">{myStats.bugs.open}</span>
                <span className="home-me-label">open bugs</span>
              </div>
              <div className="home-me-stat">
                <span className="home-me-num">{myStats.tasks.inProgress + myStats.bugs.inProgress}</span>
                <span className="home-me-label">in progress</span>
              </div>
              <div className="home-me-stat">
                <span className="home-me-num">{myStats.tasks.todo + myStats.bugs.todo}</span>
                <span className="home-me-label">to do</span>
              </div>
              {myStats.tasks.blocked + myStats.bugs.blocked > 0 && (
                <div className="home-me-stat">
                  <span className="home-me-num">{myStats.tasks.blocked + myStats.bugs.blocked}</span>
                  <span className="home-me-label">blocked</span>
                </div>
              )}
            </>
          ) : (
            <div className="page-loading">Loading your work…</div>
          )}
        </div>
      </div>

      {/* ---- 3. What each teammate is doing ---- */}
      <div className="panel">
        <div className="panel-header">
          <h2><i className="fa-solid fa-users" aria-hidden="true" /> What each teammate is doing</h2>
          <span className="panel-hint">open work right now</span>
        </div>
        {teamRows.length === 0 ? (
          <div className="empty">
            No teammates yet.{' '}
            <Link to="/team">Add your team</Link> to see everyone's work here.
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Person</th>
                  <th className="num">In progress</th>
                  <th className="num">To do</th>
                  <th className="num">Blocked</th>
                  <th className="num">Open tasks</th>
                  <th className="num">Open bugs</th>
                </tr>
              </thead>
              <tbody>
                {(() => {
                  const colorMap = buildColorMap(teamRows.map((r) => r.accountId));
                  return teamRows.map((m) => {
                  const color = colorMap.get(m.accountId) || colorFor(m.accountId);
                  return (
                    <tr key={m.accountId} className={m.isMe ? 'row-me' : undefined}>
                      <td>
                        <div className="cell-person">
                          <Avatar name={m.name} color={color} size={30} />
                          <div>
                            <div className="cell-name">
                              {m.name}
                              {m.isMe && <span className="you-badge">you</span>}
                            </div>
                            <div className="cell-role">{m.email || '—'}</div>
                          </div>
                        </div>
                      </td>
                      <td className="num">{m.tasks.inProgress + m.bugs.inProgress}</td>
                      <td className="num">{m.tasks.todo + m.bugs.todo}</td>
                      <td className="num">
                        {m.tasks.blocked + m.bugs.blocked > 0 ? (
                          <span className="chip chip-blocked" title="Blocked — stuck, needs unblocking">
                            {m.tasks.blocked + m.bugs.blocked}
                          </span>
                        ) : (
                          0
                        )}
                      </td>
                      <td className="num">
                        <span className={m.tasks.open > 0 ? 'chip chip-task' : 'chip chip-zero'}>
                          {m.tasks.open}
                        </span>
                      </td>
                      <td className="num">
                        <span className={m.bugs.open > 0 ? 'chip chip-bug' : 'chip chip-zero'}>
                          {m.bugs.open}
                        </span>
                      </td>
                    </tr>
                  );
                });
                })()}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ---- 4. Needs attention (overdue + due soon) ---- */}
      {(overdue.length > 0 || dueSoon.length > 0) && (
        <div className="panel">
          <div className="panel-header">
            <h2><i className="fa-solid fa-triangle-exclamation" aria-hidden="true" /> Needs attention</h2>
            <span className="panel-hint">open issues with due dates</span>
          </div>
          <div className="attention-grid">
            <div className="attention-col">
              <div className="attention-head overdue"><i className="fa-solid fa-calendar-xmark" aria-hidden="true" /> Overdue ({overdue.length})</div>
              {overdue.length === 0 ? (
                <div className="attention-empty">Nothing overdue.</div>
              ) : (
                overdue.map((i) => <IssueRow key={i.id} issue={i} right={`due ${formatDate(i.dueDate)}`} />)
              )}
            </div>
            <div className="attention-col">
              <div className="attention-head soon"><i className="fa-solid fa-calendar-day" aria-hidden="true" /> Due soon ({dueSoon.length})</div>
              {dueSoon.length === 0 ? (
                <div className="attention-empty">Nothing due in the next 7 days.</div>
              ) : (
                dueSoon.map((i) => <IssueRow key={i.id} issue={i} right={`due ${formatDate(i.dueDate)}`} />)
              )}
            </div>
          </div>
        </div>
      )}

      {/* ---- 5. Recently finished ---- */}
      <div className="panel">
        <div className="panel-header">
          <h2><i className="fa-solid fa-flag-checkered" aria-hidden="true" /> Recently finished</h2>
          <span className="panel-hint">completed by your circle in the last 14 days</span>
        </div>
        {recentlyCompleted.length === 0 ? (
          <div className="empty">Nothing completed in the last 14 days yet.</div>
        ) : (
          <div className="activity-list">
            {recentlyCompleted.map((i) => (
              <IssueRow
                key={i.id}
                issue={i}
                right={i.resolved ? formatDate(i.resolved) : ''}
                statusName={i.statusName}
              />
            ))}
          </div>
        )}
      </div>

      {/* ---- 6. Recent activity ---- */}
      <div className="panel">
        <div className="panel-header">
          <h2><i className="fa-solid fa-clock-rotate-left" aria-hidden="true" /> Recent activity</h2>
          <span className="panel-hint">your circle, last 7 days</span>
        </div>
        {circleActivity.length === 0 ? (
          <div className="empty">No activity from your circle in the last 7 days.</div>
        ) : (
          <div className="activity-list">
            {circleActivity.slice(0, 40).map((a) => (
              <IssueRow key={a.id} issue={a} right={formatDate(a.updated)} statusName={a.statusName} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** Compact issue row (key · title · assignee · right label) linking to Jira. */
function IssueRow({ issue, right, statusName }) {
  const color = issue.teammateId ? colorFor(issue.teammateId) : '#94a3b8';
  return (
    <a className="activity-item" href={issue.url} target="_blank" rel="noreferrer">
      <TypeBadge type={issue.type} />
      <span className="activity-key">{issue.key}</span>
      <span className="activity-title">{issue.title}</span>
      <span className="activity-meta">
        {issue.assignee && (
          <span className="activity-person">
            <Avatar name={issue.assignee.name} color={color} size={18} />
            {issue.assignee.name}
          </span>
        )}
        {statusName && <span className="activity-status">● {statusName}</span>}
        {right && <span className="activity-time">{right}</span>}
      </span>
    </a>
  );
}
