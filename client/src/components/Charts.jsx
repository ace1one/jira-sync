import React from 'react';

// Status-bucket colors used across charts (dark-theme friendly).
export const BUCKET_COLORS = {
  todo: '#64748b',
  in_progress: '#38bdf8',
  blocked: '#fb923c', // Blocked / stuck — unfinished but not moving (orange, distinct from the amber "open" chip)
  done: '#4ade80',
  declined: '#fb7185', // Declined / Rejected / Cancelled — terminal, NOT done
};

export const BUCKET_LABELS = {
  todo: 'To Do',
  in_progress: 'In Progress',
  blocked: 'Blocked',
  done: 'Done',
  declined: 'Declined',
};

/**
 * SVG donut chart.
 * @param {Array<{ label: string, value: number, color: string }>} segments
 */
export function Donut({ segments = [], size = 150, thickness = 16, centerValue, centerLabel }) {
  const total = segments.reduce((a, s) => a + (s.value || 0), 0);
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  let acc = 0;
  return (
    <div className="donut-wrap" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="rgba(148, 163, 184, 0.12)"
          strokeWidth={thickness}
        />
        {total > 0 &&
          segments
            .filter((s) => s.value > 0)
            .map((s, i) => {
              const frac = s.value / total;
              const el = (
                <circle
                  key={i}
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={thickness}
                  strokeDasharray={`${frac * c} ${c}`}
                  strokeDashoffset={-acc * c}
                  transform={`rotate(-90 ${size / 2} ${size / 2})`}
                >
                  <title>{`${s.label}: ${s.value} (${Math.round(frac * 100)}%)`}</title>
                </circle>
              );
              acc += frac;
              return el;
            })}
      </svg>
      <div className="donut-center">
        <span className="donut-center-value">{centerValue ?? total}</span>
        {centerLabel && <span className="donut-center-label">{centerLabel}</span>}
      </div>
    </div>
  );
}

/**
 * Horizontal stacked bar chart.
 * @param {Array<{ label: string, value?: number, segments: Array<{ value: number, color: string, title?: string }> }>} rows
 */
export function HBars({ rows = [] }) {
  const totals = rows.map((r) => r.segments.reduce((a, s) => a + (s.value || 0), 0));
  const max = Math.max(1, ...totals);
  return (
    <div className="hbars">
      {rows.map((r, i) => (
        <div className="hbar-row" key={i}>
          <span className="hbar-label" title={r.label}>
            {r.label}
          </span>
          <div className="hbar-track">
            {totals[i] > 0 &&
              r.segments
                .filter((s) => s.value > 0)
                .map((s, j) => (
                  <span
                    key={j}
                    className="hbar-seg"
                    title={s.title || `${r.label}: ${s.value}`}
                    style={{ width: `${(s.value / max) * 100}%`, background: s.color }}
                  />
                ))}
          </div>
          <span className="hbar-value">{r.value ?? totals[i]}</span>
        </div>
      ))}
    </div>
  );
}

/** Color legend. items: [{ color, label, value? }] */
export function Legend({ items = [] }) {
  return (
    <div className="chart-legend">
      {items.map((it, i) => (
        <span className="legend-item" key={i}>
          <span className="legend-dot" style={{ background: it.color }} />
          {it.label}
          {it.value != null && <strong>&nbsp;{it.value}</strong>}
        </span>
      ))}
    </div>
  );
}

/**
 * Merge per-member bug `byStatus` lists into one team-wide list.
 * members: rows from /api/team/stats with `bugs.byStatus`.
 */
export function mergeBugStatuses(members = []) {
  const map = new Map();
  for (const m of members) {
    for (const s of m.bugs?.byStatus || []) {
      if (!map.has(s.name)) map.set(s.name, { name: s.name, count: 0, bucket: s.bucket });
      map.get(s.name).count += s.count;
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count);
}
