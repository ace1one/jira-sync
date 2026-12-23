import React, { useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_RANGE, formatDate } from '../utils.js';

const PRESETS = [
  { days: 0, label: 'All time', title: 'No date limit — every issue' },
  { days: 7, label: '7d', title: 'Only issues updated in the last 7 days' },
  { days: 30, label: '30d', title: 'Only issues updated in the last 30 days' },
  { days: 90, label: '90d', title: 'Only issues updated in the last 90 days' },
];

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Local-timezone "YYYY-MM-DD" (never UTC — avoids off-by-one days). */
function isoOf(y, m, d) {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function todayIso() {
  const n = new Date();
  return isoOf(n.getFullYear(), n.getMonth(), n.getDate());
}

/**
 * Build the Monday-first day grid for a month, including the muted leading /
 * trailing days of the neighbour months so the calendar always looks full.
 */
function buildCells(y, m) {
  const firstOffset = (new Date(y, m, 1).getDay() + 6) % 7; // Monday = 0
  const daysInMonth = new Date(y, m + 1, 0).getDate();
  const prevDays = new Date(y, m, 0).getDate();
  const cells = [];
  for (let i = firstOffset - 1; i >= 0; i--) {
    const d = prevDays - i;
    const pm = m === 0 ? { y: y - 1, m: 11 } : { y, m: m - 1 };
    cells.push({ iso: isoOf(pm.y, pm.m, d), day: d, inMonth: false });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({ iso: isoOf(y, m, d), day: d, inMonth: true });
  }
  const tail = (7 - (cells.length % 7)) % 7;
  for (let d = 1; d <= tail; d++) {
    const nm = m === 11 ? { y: y + 1, m: 0 } : { y, m: m + 1 };
    cells.push({ iso: isoOf(nm.y, nm.m, d), day: d, inMonth: false });
  }
  return cells;
}

/** Short label for an active custom range, e.g. "Dec 1 – Dec 22". */
function rangeShort(v) {
  if (v.from && v.to) return `${formatDate(v.from)} – ${formatDate(v.to)}`;
  if (v.from) return `from ${formatDate(v.from)}`;
  if (v.to) return `up to ${formatDate(v.to)}`;
  return 'Custom';
}

/**
 * Date-range filter: quick presets (All time / 7d / 30d / 90d) plus a
 * **calendar popup** for any exact period — click a start day, then an end
 * day. The same component (and calendar design) is used by every filter in
 * the app: Team, My Work, personal reports and the Work Log.
 *
 * @param {{ value: { days: number, from: string, to: string },
 *           onChange: (range) => void,
 *           compact?: boolean }} props
 */
export default function DateRangePicker({ value = DEFAULT_RANGE, onChange, compact = false }) {
  const isCustom = Boolean(value.from || value.to);
  const [open, setOpen] = useState(false);
  const [dropUp, setDropUp] = useState(false);
  const [view, setView] = useState(() => {
    const base = value.from ? new Date(value.from) : new Date();
    return { y: base.getFullYear(), m: base.getMonth() };
  });
  // Draft range while the popup is open — only applied once both ends exist.
  const [draft, setDraft] = useState({ from: '', to: '' });
  const wrapRef = useRef(null);
  const btnRef = useRef(null);

  // Close on outside click / Escape.
  useEffect(() => {
    if (!open) return undefined;
    const onDocClick = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const openPopup = () => {
    // Flip the popup upwards when the trigger sits near the bottom of the screen.
    const r = btnRef.current?.getBoundingClientRect();
    setDropUp(r ? r.top > window.innerHeight * 0.55 : false);
    setDraft({ from: value.from || '', to: value.to || '' });
    const base = value.from ? new Date(value.from) : new Date();
    setView({ y: base.getFullYear(), m: base.getMonth() });
    setOpen(true);
  };

  const pickPreset = (days) => {
    setOpen(false);
    onChange({ days, from: '', to: '' });
  };

  const clearRange = () => {
    setDraft({ from: '', to: '' });
    onChange(DEFAULT_RANGE);
  };

  /** Click logic: 1st click = start, 2nd click = end (auto-applies). */
  const clickDay = (iso) => {
    let next;
    if (!draft.from || (draft.from && draft.to)) next = { from: iso, to: '' };
    else if (iso < draft.from) next = { from: iso, to: '' }; // end before start → new start
    else next = { from: draft.from, to: iso };
    setDraft(next);
    if (next.from && next.to) onChange({ days: 0, from: next.from, to: next.to });
  };

  const shiftMonth = (delta) => {
    setView((prev) => {
      const d = new Date(prev.y, prev.m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
  };

  const cells = useMemo(() => buildCells(view.y, view.m), [view]);
  const monthLabel = new Date(view.y, view.m, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });
  const today = todayIso();

  const hint = !draft.from
    ? 'Pick a start date'
    : !draft.to
      ? `From ${formatDate(draft.from)} — now pick the end date`
      : 'Range applied';

  return (
    <div className={`drp${compact ? ' drp-compact' : ''}`} ref={wrapRef}>
      <div className="scope-toggle drp-presets" role="group" aria-label="Date range">
        {PRESETS.map((p) => (
          <button
            key={p.days}
            className={!isCustom && (value.days || 0) === p.days ? 'active' : ''}
            onClick={() => pickPreset(p.days)}
            title={p.title}
          >
            {p.label}
          </button>
        ))}
        <button
          ref={btnRef}
          className={isCustom || open ? 'active' : ''}
          onClick={() => (open ? setOpen(false) : openPopup())}
          title="Pick a custom date range on the calendar"
          aria-haspopup="dialog"
          aria-expanded={open}
        >
          <i className="fa-solid fa-calendar-days" aria-hidden="true" /> {isCustom ? rangeShort(value) : 'Custom'}
        </button>
      </div>

      {open && (
        <div
          className={`drp-popup${dropUp ? ' up' : ''}`}
          role="dialog"
          aria-label={`Choose a date range — ${monthLabel}`}
        >
          <div className="drp-cal-head">
            <button
              type="button"
              className="icon-btn"
              onClick={() => shiftMonth(-1)}
              title="Previous month"
              aria-label="Previous month"
            >
              <i className="fa-solid fa-chevron-left" aria-hidden="true" />
            </button>
            <span className="drp-cal-title">{monthLabel}</span>
            <button
              type="button"
              className="icon-btn"
              onClick={() => shiftMonth(1)}
              title="Next month"
              aria-label="Next month"
            >
              <i className="fa-solid fa-chevron-right" aria-hidden="true" />
            </button>
          </div>

          <div className="drp-cal-grid" role="grid" aria-label="Calendar">
            {DOW.map((d) => (
              <span className="drp-cal-dow" key={d}>
                {d.slice(0, 2)}
              </span>
            ))}
            {cells.map((c) => {
              const isStart = c.iso === draft.from;
              const isEnd = c.iso === draft.to;
              const inRange =
                draft.from && draft.to && c.iso > draft.from && c.iso < draft.to;
              return (
                <button
                  type="button"
                  key={c.iso}
                  role="gridcell"
                  aria-pressed={isStart || isEnd}
                  aria-label={formatDate(c.iso)}
                  className={[
                    'drp-cal-day',
                    c.inMonth ? '' : 'out',
                    c.iso === today ? 'today' : '',
                    inRange ? 'in-range' : '',
                    isStart || isEnd ? 'endpoint' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => clickDay(c.iso)}
                >
                  {c.day}
                </button>
              );
            })}
          </div>

          <div className="drp-cal-foot">
            <span className="drp-cal-hint">{hint}</span>
            <button type="button" className="btn btn-sm" onClick={clearRange} title="Clear the range (back to all time)">
              Clear
            </button>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setOpen(false)}>
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}