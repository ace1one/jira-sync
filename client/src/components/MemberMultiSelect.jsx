import React, { useEffect, useRef, useState } from 'react';
import { useMemberFilter } from '../App.jsx';
import { colorFor } from '../utils.js';

/**
 * Member multi-select dropdown — pick WHICH teammates' data to show.
 *
 * The selection lives in a shared context (App.jsx), so the same choice
 * applies on every relevant page (Dashboard, Team, Work Log). Default: all
 * members. The trigger shows "All members" or "N of M"; the menu lists
 * every member with a checkbox, plus an "All members" row to reset.
 *
 * @param {{ members: { accountId: string, name: string }[],
 *           title?: string, minWidth?: number }} props
 */
export default function MemberMultiSelect({ members = [], title, minWidth }) {
  const { mode, selectAll, toggle, isShown } = useMemberFilter();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDocClick = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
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

  const allIds = members.map((m) => m.accountId);
  const shownCount = members.filter((m) => isShown(m.accountId)).length;
  const label =
    mode === 'all' || shownCount === members.length
      ? 'All members'
      : shownCount === 0
        ? 'No members'
        : `${shownCount} of ${members.length}`;

  return (
    <div
      className="dropdown msel"
      ref={ref}
      title={title || 'Choose which teammates to show — the choice applies on Dashboard, Team and Work Log'}
      style={minWidth ? { minWidth } : undefined}
    >
      <button
        type="button"
        className={`dropdown-btn${open ? ' open' : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="dropdown-label"><i className="fa-solid fa-users" aria-hidden="true" /> {label}</span>
        <span className="dropdown-caret"><i className="fa-solid fa-chevron-down" aria-hidden="true" /></span>
      </button>
      {open && (
        <div className="dropdown-menu msel-menu" role="listbox" aria-multiselectable="true">
          <button
            type="button"
            role="option"
            aria-selected={mode === 'all'}
            className={`dropdown-item${mode === 'all' ? ' selected' : ''}`}
            onClick={() => {
              selectAll();
              setOpen(false);
            }}
          >
            <span className="dropdown-check">{mode === 'all' ? <i className="fa-solid fa-check" aria-hidden="true" /> : ''}</span>
            <span className="dropdown-item-label">
              <strong>All members</strong>
            </span>
          </button>
          {members.length > 0 && <div className="msel-sep" aria-hidden="true" />}
          {members.map((m) => {
            const on = isShown(m.accountId);
            return (
              <button
                type="button"
                role="option"
                aria-selected={on}
                key={m.accountId}
                className={`dropdown-item${on ? ' selected' : ''}`}
                onClick={() => toggle(m.accountId, allIds)}
                title={on ? `Hide ${m.name}` : `Show ${m.name}`}
              >
                <span className={`msel-box${on ? ' on' : ''}`} aria-hidden="true">
                  {on ? <i className="fa-solid fa-check" aria-hidden="true" /> : ''}
                </span>
                <span className="dropdown-dot" style={{ background: colorFor(m.accountId) }} />
                <span className="dropdown-item-label">{m.name}</span>
              </button>
            );
          })}
          <div className="msel-foot">Applies to Dashboard · Team · Work Log</div>
        </div>
      )}
    </div>
  );
}
