import React from 'react';
import { NavLink } from 'react-router-dom';
import { useJira } from '../App.jsx';

// Simple 5-section menu. Each page answers one question, so there's no overlap:
//   Home     = "what's happening?" (everything at a glance)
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
        label: 'Home',
        icon: 'fa-house',
        desc: 'Your work + your team, at a glance',
        title: 'Home: the main page — your work, your team, finished work, and what needs attention.',
      },
      {
        to: '/my-report',
        label: 'My Work',
        icon: 'fa-user',
        desc: 'Only your tasks & bugs',
        title: 'My Work: YOUR own Jira issues — stats, charts, every issue and CSV export.',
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
        desc: 'Add people & see their work',
        title: 'Team: add/remove teammates and see each person\u2019s tasks, bugs and report.',
      },
      {
        to: '/work-log',
        label: 'Work Log',
        icon: 'fa-clock',
        desc: 'Time logged, per ticket & day',
        title: 'Work Log: time entries on team tickets — list, per-member summary and a calendar of hours per day.',
      },
      {
        to: '/browse',
        label: 'Browse',
        icon: 'fa-magnifying-glass',
        desc: 'Look through the Jira boards',
        title: 'Browse: open tasks & bugs on your team\u2019s boards (read-only).',
      },
    ],
  },
];

export default function Layout({ children }) {
  const { status, openSettings } = useJira();
  const connected = status?.connected;

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-icon"><i className="fa-solid fa-clipboard-list" aria-hidden="true" /></span>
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
          {connected ? 'Jira connected' : status?.configured ? 'Not connected' : 'Jira not set up'}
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
                  <span className="nav-text">
                    <span className="nav-label">{l.label}</span>
                    <span className="nav-desc">{l.desc}</span>
                  </span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-footer">Powered by Jira REST API</div>
      </aside>
      <main className="content">{children}</main>
    </div>
  );
}
