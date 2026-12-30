import React, { useEffect, useRef, useState } from 'react';

/**
 * Export button with a dropdown — one "Export" button on every report;
 * clicking it reveals "Export as Excel" and "Export as PDF".
 *
 * @param {{ onSelect: (format: 'excel'|'pdf') => void, disabled?: boolean,
 *           small?: boolean, primary?: boolean }} props
 */
export default function ExportMenu({ onSelect, disabled, small, primary }) {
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

  const btnClass = small ? 'btn btn-sm' : primary ? 'btn btn-primary' : 'btn';

  return (
    <div className="export-menu" ref={ref}>
      <button
        type="button"
        className={btnClass}
        onClick={() => setOpen((v) => !v)}
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <i className="fa-solid fa-download" aria-hidden="true" /> Export
        <i className="fa-solid fa-chevron-down export-caret" aria-hidden="true" />
      </button>
      {open && (
        <div className="export-menu-items" role="menu">
          <button
            type="button"
            role="menuitem"
            className="export-menu-item"
            onClick={() => {
              setOpen(false);
              onSelect('excel');
            }}
          >
            <i className="fa-solid fa-file-excel" aria-hidden="true" /> Export as Excel
          </button>
          <button
            type="button"
            role="menuitem"
            className="export-menu-item"
            onClick={() => {
              setOpen(false);
              onSelect('pdf');
            }}
          >
            <i className="fa-solid fa-file-pdf" aria-hidden="true" /> Export as PDF
          </button>
        </div>
      )}
    </div>
  );
}
