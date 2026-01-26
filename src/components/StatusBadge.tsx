import type { TaskStatus } from '../lib/types';

const STATUS_LABELS: Record<TaskStatus, string> = {
  overdue: 'Overdue',
  due_soon: 'Due Soon',
  ok: 'OK',
  never_completed: 'Never Done',
};

const STATUS_CLASSES: Record<TaskStatus, string> = {
  overdue: 'status-badge status-overdue',
  due_soon: 'status-badge status-due-soon',
  ok: 'status-badge status-ok',
  never_completed: 'status-badge status-never',
};

interface StatusBadgeProps {
  status: TaskStatus;
  suppressed?: boolean;
  suppressedUntil?: string | null;
}

export function StatusBadge({ status, suppressed, suppressedUntil }: StatusBadgeProps) {
  const baseClass = STATUS_CLASSES[status];
  const className = suppressed ? `${baseClass} status-suppressed` : baseClass;

  const title = suppressed && suppressedUntil
    ? `Suppressed until ${new Date(suppressedUntil).toLocaleDateString()}`
    : undefined;

  return (
    <span className={className} title={title}>
      {STATUS_LABELS[status]}
    </span>
  );
}
