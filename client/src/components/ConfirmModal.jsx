import React from 'react';
import Modal from './Modal.jsx';

/**
 * Reusable confirmation dialog, built on the shared Modal.
 *
 * Props:
 *   open           — show the dialog
 *   title          — heading (default "Are you sure?")
 *   message        — short text body (or pass `children` for richer content)
 *   confirmLabel   — confirm button text (default "Confirm")
 *   cancelLabel    — cancel button text (default "Cancel")
 *   danger         — render the confirm button as a destructive action (red)
 *   busy           — disable both buttons while the action runs
 *   onConfirm      — called when the confirm button is clicked
 *   onClose        — called on cancel / X / overlay click / Escape
 *
 * Example:
 *   <ConfirmModal
 *     open={!!removeTarget}
 *     title="Remove teammate"
 *     message={`Remove ${removeTarget.name} from your team?`}
 *     confirmLabel="Remove"
 *     danger
 *     onConfirm={confirmRemove}
 *     onClose={() => setRemoveTarget(null)}
 *   />
 */
export default function ConfirmModal({
  open,
  title = 'Are you sure?',
  message,
  children,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
  busy = false,
  onConfirm,
  onClose,
}) {
  // Never let the dialog close (or confirm) while an action is in flight.
  const safeClose = () => {
    if (!busy) onClose?.();
  };

  return (
    <Modal
      open={open}
      title={title}
      onClose={safeClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={safeClose} disabled={busy}>
            {cancelLabel}
          </button>
          <button
            className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}
            onClick={() => {
              if (!busy) onConfirm?.();
            }}
            disabled={busy}
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </>
      }
    >
      {message ? <p className="confirm-message">{message}</p> : children}
    </Modal>
  );
}