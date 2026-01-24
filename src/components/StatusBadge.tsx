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

export function StatusBadge({ status }: { status: TaskStatus }) {
  return <span className={STATUS_CLASSES[status]}>{STATUS_LABELS[status]}</span>;
}
