import { useState, useEffect } from 'react';
import { getTaskCompletions, type TaskWithStatus } from '../../lib/api';
import type { Completion, Reading, EffectiveReading } from '../../lib/types';
import { StatusBadge } from '../../components/StatusBadge';
import { useTaskMutations } from '../../hooks';
import { formatInterval } from '../../lib/format';
import { SnoozeDropdown } from './SnoozeDropdown';
import type { OpenForm } from './types';

interface TaskRowProps {
  task: TaskWithStatus;
  readings: Reading[] | null;
  effectiveReadings: EffectiveReading[] | null;
  openForm: OpenForm;
  setOpenForm: (form: OpenForm) => void;
}

export function TaskRow({
  task,
  readings,
  effectiveReadings,
  openForm,
  setOpenForm,
}: TaskRowProps) {
  const { update, remove, complete, snooze, unsnooze, isUpdating, isDeleting, isCompleting, isSnoozing } =
    useTaskMutations(task.id);

  // Get current reading for this task's usage unit
  let currentReading: number | undefined;
  if (task.interval_usage_unit) {
    const effectiveReading = effectiveReadings?.find(
      (r) => r.meter_type === task.interval_usage_unit
    );
    if (effectiveReading) {
      currentReading = effectiveReading.parent_value;
    } else {
      currentReading = readings?.find(
        (r) => r.meter_type === task.interval_usage_unit
      )?.value;
    }
  }

  const [showHistory, setShowHistory] = useState(false);
  const [completions, setCompletions] = useState<Completion[] | null>(null);

  // Completion form state
  const [completedDate, setCompletedDate] = useState('');
  const [notes, setNotes] = useState('');
  const [meterReading, setMeterReading] = useState('');
  const [newExpirationDate, setNewExpirationDate] = useState('');

  // Edit form state
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editTaskUrl, setEditTaskUrl] = useState('');

  // Set last done form state
  const [lastDoneDate, setLastDoneDate] = useState('');
  const [lastDoneMeterReading, setLastDoneMeterReading] = useState('');

  const isEditing = openForm?.type === 'task-edit' && openForm.taskId === task.id;
  const showCompletionForm = openForm?.type === 'task-complete' && openForm.taskId === task.id;
  const showSetLastDone = openForm?.type === 'task-set-last-done' && openForm.taskId === task.id;

  // Reset edit form state when form closes
  useEffect(() => {
    if (!isEditing) {
      setEditName('');
      setEditDescription('');
      setEditTaskUrl('');
    }
  }, [isEditing]);

  // Reset completion form state when form closes
  useEffect(() => {
    if (!showCompletionForm) {
      setCompletedDate('');
      setNotes('');
      setMeterReading('');
      setNewExpirationDate('');
    }
  }, [showCompletionForm]);

  // Reset set-last-done form state when form closes
  useEffect(() => {
    if (!showSetLastDone) {
      setLastDoneDate('');
      setLastDoneMeterReading('');
    }
  }, [showSetLastDone]);

  const startEditing = () => {
    setEditName(task.name);
    setEditDescription(task.description || '');
    setEditTaskUrl(task.url || '');
    setOpenForm({ type: 'task-edit', taskId: task.id });
  };

  const cancelEditing = () => {
    setOpenForm(null);
    setEditName('');
    setEditDescription('');
    setEditTaskUrl('');
  };

  const saveEditing = () => {
    if (!editName.trim()) return;
    update.mutate(
      {
        name: editName.trim(),
        description: editDescription.trim() || undefined,
        url: editTaskUrl.trim() || null,
      },
      { onSuccess: () => setOpenForm(null) }
    );
  };

  const handleDeleteTask = () => {
    const confirmed = window.confirm(
      `Are you sure you want to delete "${task.name}"?\n\nThis will also delete all completion history.`
    );
    if (!confirmed) return;
    remove.mutate();
  };

  const loadHistory = async () => {
    if (completions === null) {
      const data = await getTaskCompletions(task.id);
      setCompletions(data);
    }
    setShowHistory(!showHistory);
  };

  const openCompletionForm = () => {
    setCompletedDate(new Date().toISOString().split('T')[0]);
    if (currentReading !== undefined) {
      setMeterReading(currentReading.toString());
    }
    setOpenForm({ type: 'task-complete', taskId: task.id });
  };

  const handleComplete = async (e: React.FormEvent) => {
    e.preventDefault();

    const completedAt = completedDate
      ? new Date(completedDate + 'T23:59:59').toISOString()
      : undefined;

    await complete.mutateAsync({
      completed_at: completedAt,
      notes: notes || undefined,
      meter_reading: meterReading ? parseFloat(meterReading) : undefined,
      meter_type: task.interval_usage_unit || undefined,
    });

    if (task.interval_type === 'expiration' && newExpirationDate) {
      await update.mutateAsync({ due_date: newExpirationDate });
    }

    setOpenForm(null);
    setCompletions(null);
  };

  const handleSetLastDone = (e: React.FormEvent) => {
    e.preventDefault();
    if (!lastDoneDate) return;

    const date = new Date(lastDoneDate + 'T23:59:59');
    complete.mutate(
      {
        completed_at: date.toISOString(),
        notes: 'Initial completion (set retroactively)',
        meter_reading: lastDoneMeterReading ? parseFloat(lastDoneMeterReading) : undefined,
        meter_type: task.interval_usage_unit || undefined,
      },
      {
        onSuccess: () => {
          setOpenForm(null);
          setCompletions(null);
        },
      }
    );
  };

  return (
    <div className="task-row">
      <div className="task-info">
        {isEditing ? (
          <div className="task-edit-form">
            <input
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="edit-task-name-input"
              autoFocus
              required
            />
            <input
              type="text"
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
              placeholder="Description (optional)"
              className="edit-task-description-input"
            />
            <input
              type="url"
              value={editTaskUrl}
              onChange={(e) => setEditTaskUrl(e.target.value)}
              placeholder="URL (optional)"
              className="edit-task-url-input"
            />
            <div className="edit-actions">
              <button
                className="btn btn-primary btn-small"
                onClick={saveEditing}
                disabled={isUpdating || !editName.trim()}
              >
                {isUpdating ? 'Saving...' : 'Save'}
              </button>
              <button
                className="btn btn-secondary btn-small"
                onClick={cancelEditing}
                disabled={isUpdating}
              >
                Cancel
              </button>
              <button
                className="btn btn-small btn-danger btn-delete"
                onClick={handleDeleteTask}
                disabled={isUpdating || isDeleting}
              >
                {isDeleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="task-header">
              <strong className="task-name clickable" onClick={startEditing} title="Click to edit">
                {task.name}
              </strong>
              <StatusBadge
                status={task.status}
                suppressed={task.is_suppressed}
                suppressedUntil={task.suppressed_until}
              />
            </div>
            {task.description ? (
              <p className="task-description clickable" onClick={startEditing} title="Click to edit">
                {task.description}
              </p>
            ) : (
              <p className="task-description-empty clickable" onClick={startEditing} title="Click to add description">
                Add description...
              </p>
            )}
            {task.url && (
              <p className="task-url">
                <a href={task.url} target="_blank" rel="noopener noreferrer">
                  {task.url}
                </a>
              </p>
            )}
          </>
        )}
        <div className="task-meta">
          <span className="interval">{formatInterval(task)}</span>
          {task.interval_type === 'expiration' ? (
            task.last_completion && (
              <span className="last-done">
                Last: {new Date(task.last_completion.completed_at).toLocaleDateString()}
              </span>
            )
          ) : task.last_completion ? (
            <span className="last-done">
              {task.interval_type === 'once' ? 'Completed' : 'Last'}: {new Date(task.last_completion.completed_at).toLocaleDateString()}
            </span>
          ) : task.interval_type === 'once' ? (
            <span className="never-done">Not completed</span>
          ) : (
            <span
              className="never-done clickable"
              onClick={() => setOpenForm({ type: 'task-set-last-done', taskId: task.id })}
              title="Click to set initial completion date"
            >
              Never done
            </span>
          )}
          {task.due_date && task.interval_type === 'expiration' && (
            <span className="due-date">
              Expires: {new Date(task.due_date).toLocaleDateString()}
            </span>
          )}
          {task.due_date && task.interval_type !== 'expiration' && (
            <span className="due-date">
              Due: {new Date(task.due_date).toLocaleDateString()}
            </span>
          )}
          {task.due_usage && task.interval_usage_unit && (
            <span className="due-usage">
              Due at {task.due_usage} {task.interval_usage_unit}
            </span>
          )}
        </div>
      </div>

      <div className="task-actions">
        <button
          className="btn btn-small btn-secondary"
          onClick={loadHistory}
        >
          {showHistory ? 'Hide History' : 'History'}
        </button>
        {task.is_suppressed ? (
          <button
            className="btn btn-small btn-secondary"
            onClick={() => unsnooze.mutate()}
            disabled={isSnoozing}
          >
            {isSnoozing ? '...' : 'Unsnooze'}
          </button>
        ) : task.status === 'overdue' ? (
          <SnoozeDropdown
            onSnooze={(days) => snooze.mutate(days)}
            isPending={isSnoozing}
          />
        ) : null}
        {!showCompletionForm && !(task.interval_type === 'once' && task.last_completion) && (
          <button
            className="btn btn-small btn-primary"
            onClick={openCompletionForm}
          >
            {task.interval_type === 'once' ? 'Mark Complete' : 'Log Completion'}
          </button>
        )}
      </div>

      {showCompletionForm && (
        <form className="completion-form" onSubmit={handleComplete}>
          <div className="completion-form-row">
            <div className="completion-date-field">
              <label>Completed on</label>
              <input
                type="date"
                value={completedDate}
                onChange={(e) => setCompletedDate(e.target.value)}
                autoFocus
                required
              />
            </div>
            {task.interval_usage_unit && (
              <div className="meter-reading-field">
                <label>{task.interval_usage_unit} at completion</label>
                <input
                  type="number"
                  step="0.1"
                  value={meterReading}
                  onChange={(e) => setMeterReading(e.target.value)}
                />
              </div>
            )}
          </div>
          <textarea
            placeholder="Notes (optional)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
          />
          {task.interval_type === 'expiration' && (
            <div className="completion-date-field">
              <label>New expiration date</label>
              <input
                type="date"
                value={newExpirationDate}
                onChange={(e) => setNewExpirationDate(e.target.value)}
                required
              />
            </div>
          )}
          <div className="form-buttons">
            <button
              type="button"
              className="btn btn-small btn-secondary"
              onClick={() => setOpenForm(null)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-small btn-primary"
              disabled={isCompleting}
            >
              {isCompleting ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>
      )}

      {showSetLastDone && (
        <form className="set-last-done-form" onSubmit={handleSetLastDone}>
          <label>When was this task last completed?</label>
          <div className="form-row">
            <input
              type="date"
              value={lastDoneDate}
              onChange={(e) => setLastDoneDate(e.target.value)}
              required
              autoFocus
            />
            {task.interval_usage_unit && (
              <input
                type="number"
                step="0.1"
                placeholder={`${task.interval_usage_unit} at completion`}
                value={lastDoneMeterReading}
                onChange={(e) => setLastDoneMeterReading(e.target.value)}
              />
            )}
          </div>
          <div className="form-buttons">
            <button
              type="button"
              className="btn btn-small btn-secondary"
              onClick={() => setOpenForm(null)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-small btn-primary"
              disabled={isCompleting || !lastDoneDate}
            >
              {isCompleting ? 'Saving...' : 'Set'}
            </button>
          </div>
        </form>
      )}

      {showHistory && (
        <div className="completion-history">
          <h4>Completion History</h4>
          {completions === null ? (
            <p className="empty-text">Loading...</p>
          ) : completions.length === 0 ? (
            <p className="empty-text">No completions recorded yet.</p>
          ) : (
            <ul className="history-list">
              {completions.map((c) => (
                <li key={c.id} className="history-item">
                  <div className="history-date">
                    {new Date(c.completed_at).toLocaleDateString()}
                    {c.meter_reading !== null && (
                      <span className="history-reading">
                        @ {c.meter_reading} {c.meter_type}
                      </span>
                    )}
                  </div>
                  {c.notes && <p className="history-notes">{c.notes}</p>}
                  <div className="history-by">by {c.completed_by}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
