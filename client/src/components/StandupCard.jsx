import React, { useCallback, useEffect, useState } from 'react';
import { jiraApi } from '../jiraApi.js';
import Avatar from './Avatar.jsx';
import { buildColorMap, colorFor, formatDateTime } from '../utils.js';

// "Since your last visit" — the standup card on Dashboard.
//
// The timestamp of the last visit lives in THIS browser's localStorage. Every
// load asks the server what changed for the team since then (created /
// finished / in-progress-touched / other). "Mark as read" moves the
// timestamp to now, so the next visit shows only what happened after.
const LAST_VISIT_KEY = 'jiraBoardTracker.lastVisit';

function readLastVisit() {
  try {
    const v = localStorage.getItem(LAST_VISIT_KEY);
    return v && !Number.isNaN(Date.parse(v)) ? v : null;
  } catch {
    return null;
  }
}

const BUCKETS = [
  { id: 'created', label: 'New', icon: 'fa-circle-plus', chip: 'bd-todo' },
  { id: 'finished', label: 'Finished', icon: 'fa-circle-check', chip: 'bd-done' },
  { id: 'active', label: 'In progress', icon: 'fa-person-digging', chip: 'bd-in_progress' },
  { id: 'other', label: 'Other activity', icon: 'fa-pen', chip: 'bd-none' },
];

const MAX_LISTED = 10;

export default function StandupCard() {
  // First ever visit: no timestamp stored → preview the last 24 hours.
  const [sinceState, setSinceState] = useState(() => {
    const last = readLastVisit();
    return {
      value: last || new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
      firstVisit: !last,
    };
  });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async (sinceIso) => {
    setLoading(true);
    setError(null);
    try {
      setData(await jiraApi.standup(sinceIso));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(sinceState.value);
  }, [sinceState, load]);

  const markAsRead = () => {
    const now = new Date().toISOString();
    try {
      localStorage.setItem(LAST_VISIT_KEY, now);
    } catch {
      /* private mode — the card still works for this session */
    }
    setSinceState({ value: now, firstVisit: false });
  };

  const totals = data?.totals;
  const hasChanges = Boolean(totals && totals.touched > 0);
  const activeMembers = (data?.members ?? []).filter(
    (m) => m.created + m.finished + m.active + m.other > 0
  );

  return (
    <div className="panel standup-card">
      <div className="panel-header standup-header">
        <h2>
          <i className="fa-solid fa-clock-rotate-left" aria-hidden="true" /> Since your last
          visit
        </h2>
        <div className="standup-header-right">
          {data && (
            <span className="standup-since">
              {sinceState.firstVisit ? 'first visit — last 24h · ' : 'since '}
              {formatDateTime(data.since)}
            </span>
          )}
          <button className="btn btn-sm" onClick={markAsRead} disabled={loading || !data}>
            <i className="fa-solid fa-check" aria-hidden="true" /> Mark as read
          </button>
        </div>
      </div>

      {loading && !data ? (
        <div className="page-loading">Checking for team activity…</div>
      ) : error ? (
        <div className="form-error">{error}</div>
      ) : !hasChanges ? (
        <div className="standup-quiet">
          <i className="fa-solid fa-mug-hot" aria-hidden="true" />
          <span>
            All quiet — no team changes since {data ? formatDateTime(data.since) : 'your last visit'}.
          </span>
        </div>
      ) : (
        <>
          {/* Summary chips */}
          <div className="bd-chips standup-chips">
            {BUCKETS.filter((b) => totals[b.id] > 0).map((b) => (
              <span key={b.id} className={`bd-chip ${b.chip}`}>
                <i className={`fa-solid ${b.icon}`} aria-hidden="true" />
                <span>
                  {totals[b.id]} {b.label.toLowerCase()}
                </span>
              </span>
            ))}
            {data.truncated && (
              <span className="standup-truncated">
                showing the 80 most recent of more changes
              </span>
            )}
          </div>

          {/* Per-teammate counts */}
          {activeMembers.length > 0 && (() => {
            const colorMap = buildColorMap(activeMembers.map((m) => m.accountId));
            return (
            <div className="standup-members">
              {activeMembers.map((m) => (
                <div className="standup-member" key={m.accountId}>
                  <Avatar name={m.name} color={colorMap.get(m.accountId) || colorFor(m.accountId)} size={26} />
                  <span className="standup-member-name">{m.name}</span>
                  <span className="standup-member-counts">
                    {m.created > 0 && (
                      <em title={`${m.created} new`}>
                        <i className="fa-solid fa-circle-plus" aria-hidden="true" />
                        {m.created}
                      </em>
                    )}
                    {m.finished > 0 && (
                      <em title={`${m.finished} finished`}>
                        <i className="fa-solid fa-circle-check" aria-hidden="true" />
                        {m.finished}
                      </em>
                    )}
                    {m.active > 0 && (
                      <em title={`${m.active} in progress`}>
                        <i className="fa-solid fa-person-digging" aria-hidden="true" />
                        {m.active}
                      </em>
                    )}
                    {m.other > 0 && (
                      <em title={`${m.other} other`}>
                        <i className="fa-solid fa-pen" aria-hidden="true" />
                        {m.other}
                      </em>
                    )}
                  </span>
                </div>
              ))}
            </div>
            );
          })()}

          {/* Issue lists, newest-relevant first */}
          {BUCKETS.map((b) => {
            const list = data.buckets?.[b.id] ?? [];
            if (list.length === 0) return null;
            return (
              <div className="standup-group" key={b.id}>
                <div className="standup-group-title">
                  <i className={`fa-solid ${b.icon}`} aria-hidden="true" /> {b.label}
                  <span className="standup-group-count">{list.length}</span>
                </div>
                <ul className="standup-issues">
                  {list.slice(0, MAX_LISTED).map((i) => (
                    <li className="standup-issue" key={i.id}>
                      <i
                        className={`fa-solid ${i.type === 'bug' ? 'fa-bug' : 'fa-list-check'} standup-issue-type${i.type === 'bug' ? ' bug' : ''}`}
                        title={i.issueTypeName || i.type}
                      />
                      <a
                        className="standup-issue-key"
                        href={i.url || '#'}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {i.key}
                      </a>
                      <span className="standup-issue-title">{i.title}</span>
                      <span className="standup-issue-who">{i.assignee?.name || '—'}</span>
                      {i.statusName && <span className="standup-issue-status">{i.statusName}</span>}
                    </li>
                  ))}
                  {list.length > MAX_LISTED && (
                    <li className="standup-more">+{list.length - MAX_LISTED} more in Jira</li>
                  )}
                </ul>
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
