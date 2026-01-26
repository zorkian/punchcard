import type { Task, Completion, TaskStatus } from './types';

const DUE_SOON_DAYS = 30;
const DUE_SOON_USAGE_PERCENT = 0.1; // 10% of interval

interface StatusResult {
  status: TaskStatus;
  due_date: string | null;
  due_usage: number | null;
}

/**
 * Calculate the status of a task based on its interval type and last completion.
 */
export function calculateTaskStatus(
  task: Task,
  lastCompletion: Completion | null,
  latestReading: number | null
): StatusResult {
  // One-time tasks
  if (task.interval_type === 'once') {
    if (lastCompletion) {
      return { status: 'ok', due_date: null, due_usage: null };
    }
    // Check if there's a due date set
    if (task.due_date) {
      const now = new Date();
      const dueDate = new Date(task.due_date);
      const dueSoonDate = new Date(dueDate);
      dueSoonDate.setDate(dueSoonDate.getDate() - DUE_SOON_DAYS);

      if (now > dueDate) {
        return { status: 'overdue', due_date: task.due_date, due_usage: null };
      } else if (now >= dueSoonDate) {
        return { status: 'due_soon', due_date: task.due_date, due_usage: null };
      }
      return { status: 'ok', due_date: task.due_date, due_usage: null };
    }
    return { status: 'never_completed', due_date: null, due_usage: null };
  }

  // Expiration tasks - status based purely on the due_date field
  // The due_date is set manually and updated each time the task is completed
  if (task.interval_type === 'expiration') {
    if (!task.due_date) {
      return { status: 'never_completed', due_date: null, due_usage: null };
    }
    const now = new Date();
    const dueDate = new Date(task.due_date);
    const dueSoonDate = new Date(dueDate);
    dueSoonDate.setDate(dueSoonDate.getDate() - DUE_SOON_DAYS);

    if (now > dueDate) {
      return { status: 'overdue', due_date: task.due_date, due_usage: null };
    } else if (now >= dueSoonDate) {
      return { status: 'due_soon', due_date: task.due_date, due_usage: null };
    }
    return { status: 'ok', due_date: task.due_date, due_usage: null };
  }

  // Never completed recurring tasks
  if (!lastCompletion) {
    return {
      status: 'never_completed',
      due_date: null,
      due_usage: null,
    };
  }

  const now = new Date();
  let dueDate: Date | null = null;
  let dueUsage: number | null = null;
  let isOverdueByDate = false;
  let isDueSoonByDate = false;
  let isOverdueByUsage = false;
  let isDueSoonByUsage = false;

  // Calculate calendar-based due date
  if (
    task.interval_months &&
    ['calendar', 'calendar_or_usage'].includes(task.interval_type)
  ) {
    dueDate = getCalendarDueDate(
      new Date(lastCompletion.completed_at),
      task.interval_months
    );
    isOverdueByDate = now > dueDate;

    const dueSoonDate = new Date(dueDate);
    dueSoonDate.setDate(dueSoonDate.getDate() - DUE_SOON_DAYS);
    isDueSoonByDate = now >= dueSoonDate;
  }

  // Calculate days-based due date
  if (
    task.interval_days &&
    ['days', 'days_or_usage'].includes(task.interval_type)
  ) {
    dueDate = new Date(lastCompletion.completed_at);
    dueDate.setDate(dueDate.getDate() + task.interval_days);
    isOverdueByDate = now > dueDate;

    const dueSoonDate = new Date(dueDate);
    dueSoonDate.setDate(dueSoonDate.getDate() - DUE_SOON_DAYS);
    isDueSoonByDate = now >= dueSoonDate;
  }

  // Calculate usage-based due
  if (
    task.interval_usage_value &&
    ['usage', 'calendar_or_usage', 'days_or_usage'].includes(task.interval_type)
  ) {
    const completionReading = lastCompletion.meter_reading;
    if (completionReading !== null) {
      dueUsage = completionReading + task.interval_usage_value;

      if (latestReading !== null) {
        isOverdueByUsage = latestReading >= dueUsage;

        const dueSoonThreshold =
          dueUsage - task.interval_usage_value * DUE_SOON_USAGE_PERCENT;
        isDueSoonByUsage = latestReading >= dueSoonThreshold;
      }
    }
  }

  // Determine final status based on interval type
  let status: TaskStatus = 'ok';

  if (task.interval_type === 'calendar' || task.interval_type === 'days') {
    // Pure time-based
    if (isOverdueByDate) status = 'overdue';
    else if (isDueSoonByDate) status = 'due_soon';
  } else if (task.interval_type === 'usage') {
    // Pure usage-based
    if (isOverdueByUsage) status = 'overdue';
    else if (isDueSoonByUsage) status = 'due_soon';
  } else if (
    task.interval_type === 'calendar_or_usage' ||
    task.interval_type === 'days_or_usage'
  ) {
    // Combined: whichever threshold is crossed first
    if (isOverdueByDate || isOverdueByUsage) status = 'overdue';
    else if (isDueSoonByDate || isDueSoonByUsage) status = 'due_soon';
  }

  return {
    status,
    due_date: dueDate?.toISOString() || null,
    due_usage: dueUsage,
  };
}

/**
 * Aviation-style calendar due date: end of month, N months after completion.
 * Example: Completed May 15, 2024 with 12 months → Due by May 31, 2025
 */
function getCalendarDueDate(completedAt: Date, months: number): Date {
  const due = new Date(completedAt);
  due.setMonth(due.getMonth() + months + 1); // Move to next month
  due.setDate(0); // Back to last day of target month
  due.setHours(23, 59, 59, 999);
  return due;
}
