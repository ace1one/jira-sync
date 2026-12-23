import React from 'react';

/**
 * Stat card — one shared, muted accent for every card (minimal UI), with a
 * Font Awesome icon instead of a colored emoji.
 *
 * @param {{ label: string, value: any, iconClass?: string, sub?: string }} props
 *        iconClass: Font Awesome solid icon name, e.g. "fa-bug" (no prefix).
 */
export default function StatCard({ label, value, iconClass = 'fa-chart-simple', sub }) {
  return (
    <div className="stat-card" style={{ '--accent': '#818cf8' }}>
      <div className="stat-icon">
        <i className={`fa-solid ${iconClass}`} aria-hidden="true" />
      </div>
      <div className="stat-info">
        <div className="stat-value">{value}</div>
        <div className="stat-label">{label}</div>
        {sub && <div className="stat-sub">{sub}</div>}
      </div>
    </div>
  );
}