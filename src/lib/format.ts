import type { TaskWithStatus } from './api';

export function formatInterval(task: TaskWithStatus): string {
  const parts: string[] = [];

  if (task.interval_type === 'once') {
    return 'One-time';
  }

  if (task.interval_type === 'expiration') {
    return 'Expiration';
  }

  const showCalendar = ['calendar', 'calendar_or_usage'].includes(task.interval_type);
  if (showCalendar && task.interval_months) {
    parts.push(
      task.interval_months === 12
        ? 'Annual'
        : task.interval_months === 24
          ? 'Biennial'
          : `Every ${task.interval_months} months`
    );
  }

  const showDays = ['days', 'days_or_usage'].includes(task.interval_type);
  if (showDays && task.interval_days) {
    parts.push(`Every ${task.interval_days} days`);
  }

  const showUsage = ['usage', 'calendar_or_usage', 'days_or_usage'].includes(task.interval_type);
  if (showUsage && task.interval_usage_value && task.interval_usage_unit) {
    parts.push(`Every ${task.interval_usage_value} ${task.interval_usage_unit}`);
  }

  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0];
  return parts.join(' or ');
}
