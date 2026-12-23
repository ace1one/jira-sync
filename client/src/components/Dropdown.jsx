import React, { useEffect, useRef, useState } from 'react';

/**
 * Styled dropdown — replaces the native <select>, which looks inconsistent
 * across browsers and cannot be themed.
 * @param {{ value: string, options: { value: string, label: string }[],
 *           onChange: (value: string) => void, placeholder?: string,
 *           title?: string, minWidth?: number }} props
 */
export default function Dropdown({
  value,
  options = [],
  onChange,
  placeholder = 'Select…',
  title,
  minWidth,
}) {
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

  const selected = options.find((o) => o.value === value);

  return (
    <div className="dropdown" ref={ref} title={title} style={minWidth ? { minWidth } : undefined}>
      <button
        type="button"
        className={`dropdown-btn${open ? ' open' : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        {selected?.color && (
          <span className="dropdown-dot" style={{ background: selected.color }} />
        )}
        <span className="dropdown-label">{selected ? selected.label : placeholder}</span>
        <span className="dropdown-caret"><i className="fa-solid fa-chevron-down" aria-hidden="true" /></span>
      </button>
      {open && (
        <div className="dropdown-menu" role="listbox">
          {options.map((o) => (
            <button
              type="button"
              key={o.value}
              role="option"
              aria-selected={o.value === value}
              className={`dropdown-item${o.value === value ? ' selected' : ''}`}
              onClick={() => {
                onChange(o.value);
                setOpen(false);
              }}
            >
              <span className="dropdown-check">{o.value === value ? <i className="fa-solid fa-check" aria-hidden="true" /> : ''}</span>
              {o.color && <span className="dropdown-dot" style={{ background: o.color }} />}
              <span className="dropdown-item-label">{o.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
