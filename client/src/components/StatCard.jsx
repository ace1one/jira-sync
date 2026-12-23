import React from 'react';

/**
 * Stat card — shared by every page (Dashboard, Team, …).
 * Flat, quiet design: no colored left bar, no hover lift. Label on top,
 * big number, optional sub-line; soft-indigo icon chip.
 *
 * @param {{ label: string, value: any, iconClass?: string, sub?: string }} props
 *        iconClass: Font Awesome solid icon name, e.g. "fa-bug" (no prefix).
 */
export default function StatCard({ label, value, iconClass = 'fa-chart-simple', sub }) {
  return (
    <div className="stat-card">
      <div className="stat-icon">
        <i className={`fa-solid ${iconClass}`} aria-hidden="true" />
      </div>
      <div className="stat-info">
        <div className="stat-label">{label}</div>
        <div className="stat-value">{value}</div>
        {sub && <div className="stat-sub">{sub}</div>}
      </div>
    </div>
  );
}
