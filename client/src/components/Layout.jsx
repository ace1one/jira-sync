import React, { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { useJira } from '../App.jsx';

// Collapsed-sidebar preference persists per browser.
const SIDEBAR_KEY = 'jiraBoardTracker.sidebarCollapsed';

// Simple 5-section menu. Each page answers one question, so there's no overlap:
//   Dashboard = "what's happening?" (everything at a glance)
//   My Work  = "what about ME?"
//   Team     = "who's on the team & their work" (manage + report)
//   Work Log = "where did the time go?" (entries, summary, calendar)
//   Browse   = "show me the Jira boards"
const groups = [
  {
    title: 'Start here',
    links: [
      {
        to: '/',
        label: 'Dashboard',
        icon: 'fa-gauge-high',
        title: 'Dashboard: the main page — your work, your team, finished work, and what needs attention.',
      },
      {
        to: '/my-report',
        label: 'My Work',
        icon: 'fa-user',
        title: 'My Work: YOUR own Jira issues — stats, charts, every issue and Excel/PDF export.',
      },
    ],
  },
  {
    title: 'Team & Jira',
    links: [
      {
        to: '/team',
        label: 'Team',
        icon: 'fa-users',
        title: 'Team: add/remove teammates and see each person\u2019s tasks, bugs and report.',
      },
      {
        to: '/work-log',
        label: 'Work Log',
        icon: 'fa-clock',
        title: 'Work Log: time entries on team tickets — list, per-member summary and a calendar of hours per day.',
      },
      {
        to: '/browse',
        label: 'Browse',
        icon: 'fa-magnifying-glass',
        title: 'Browse: open tasks & bugs on your team\u2019s boards (read-only).',
      },
    ],
  },
];

export default function Layout({ children }) {
  const { status, openSettings } = useJira();
  const connected = status?.connected;

  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(SIDEBAR_KEY) === '1';
    } catch {
      return false;
    }
  });

  const toggleSidebar = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_KEY, next ? '1' : '0');
      } catch {
        /* private mode — the toggle still works for this session */
      }
      return next;
    });
  };

  return (
    <div className={`layout${collapsed ? ' sidebar-collapsed' : ''}`}>
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="3" width="18" height="18" rx="4" />
              <path d="M8 7v10" />
              <path d="M12 7v6" />
              <path d="M16 7v8" />
            </svg>
          </span>
          <div>
            <div className="brand-title">Jira Board</div>
            <div className="brand-sub">Tracker</div>
          </div>
        </div>

        <button
          type="button"
          className={`conn-pill conn-pill-btn ${connected ? 'on' : 'off'}`}
          onClick={openSettings}
          title="Jira connection settings"
        >
          <span className="conn-pill-dot" />
          <span className="conn-pill-label">
            {connected ? 'Jira connected' : status?.configured ? 'Not connected' : 'Jira not set up'}
          </span>
          <i className="fa-solid fa-gear conn-pill-gear" aria-hidden="true" />
        </button>

        <nav className="nav">
          {groups.map((g) => (
            <div className="nav-group" key={g.title}>
              <div className="nav-group-title">{g.title}</div>
              {g.links.map((l) => (
                <NavLink
                  key={l.to}
                  to={l.to}
                  end={l.to === '/'}
                  title={l.title}
                  className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
                >
                  <span className="nav-icon"><i className={`fa-solid ${l.icon}`} aria-hidden="true" /></span>
                  <span className="nav-label">{l.label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-footer">Powered by Jira REST API</div>

        <button
          type="button"
          className="sidebar-toggle"
          onClick={toggleSidebar}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          <i className={`fa-solid fa-angles-${collapsed ? 'right' : 'left'}`} aria-hidden="true" />
        </button>
      </aside>
      <main className="content">{children}</main>
    </div>
  );
}
