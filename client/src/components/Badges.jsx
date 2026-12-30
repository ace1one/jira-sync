import React from 'react';

export const STATUS_META = {
  todo: { label: 'To Do', className: 'status-todo' },
  in_progress: { label: 'In Progress', className: 'status-progress' },
  blocked: { label: 'Blocked', className: 'status-blocked' },
  done: { label: 'Done', className: 'status-done' },
  declined: { label: 'Declined', className: 'status-declined' },
};

export const PRIORITY_META = {
  low: { label: 'Low', className: 'prio-low' },
  medium: { label: 'Medium', className: 'prio-medium' },
  high: { label: 'High', className: 'prio-high' },
  urgent: { label: 'Urgent', className: 'prio-urgent' },
};

export function StatusBadge({ status }) {
  const meta = STATUS_META[status] || STATUS_META.todo;
  return <span className={`badge ${meta.className}`}>{meta.label}</span>;
}

export function PriorityBadge({ priority }) {
  const meta = PRIORITY_META[priority] || PRIORITY_META.medium;
  return <span className={`badge ${meta.className}`}>{meta.label}</span>;
}

export function TypeBadge({ type }) {
  return type === 'bug' ? (
    <span className="badge type-bug"><i className="fa-solid fa-bug" aria-hidden="true" /> Bug</span>
  ) : (
    <span className="badge type-task"><i className="fa-solid fa-check" aria-hidden="true" /> Task</span>
  );
}