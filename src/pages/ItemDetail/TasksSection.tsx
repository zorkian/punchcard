import { useState, useEffect } from 'react';
import type { TaskWithStatus } from '../../lib/api';
import type { Reading, EffectiveReading, IntervalType } from '../../lib/types';
import { useCreateTask } from '../../hooks';
import { TaskRow } from './TaskRow';
import type { OpenForm } from './types';

interface TasksSectionProps {
  itemId: string;
  tasks: TaskWithStatus[] | null;
  readings: Reading[] | null;
  effectiveReadings: EffectiveReading[] | null;
  openForm: OpenForm;
  setOpenForm: (form: OpenForm) => void;
}

export function TasksSection({
  itemId,
  tasks,
  readings,
  effectiveReadings,
  openForm,
  setOpenForm,
}: TasksSectionProps) {
  const createTask = useCreateTask(itemId);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [taskUrl, setTaskUrl] = useState('');
  const [intervalType, setIntervalType] = useState<IntervalType>('calendar');
  const [intervalMonths, setIntervalMonths] = useState('12');
  const [intervalDays, setIntervalDays] = useState('');
  const [intervalUsageValue, setIntervalUsageValue] = useState('');
  const [intervalUsageUnit, setIntervalUsageUnit] = useState('hours');
  const [dueDate, setDueDate] = useState('');

  const showForm = openForm?.type === 'task-add';

  // Reset form state when form closes
  useEffect(() => {
    if (!showForm) {
      setName('');
      setDescription('');
      setTaskUrl('');
      setIntervalType('calendar');
      setIntervalMonths('12');
      setIntervalDays('');
      setIntervalUsageValue('');
      setIntervalUsageUnit('hours');
      setDueDate('');
    }
  }, [showForm]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name) return;

    createTask.mutate(
      {
        name,
        description: description || undefined,
        url: taskUrl || undefined,
        interval_type: intervalType,
        interval_months: intervalMonths ? parseInt(intervalMonths) : undefined,
        interval_days: intervalDays ? parseInt(intervalDays) : undefined,
        interval_usage_value: intervalUsageValue ? parseFloat(intervalUsageValue) : undefined,
        interval_usage_unit: intervalUsageValue ? intervalUsageUnit : undefined,
        due_date: dueDate || undefined,
      },
      { onSuccess: () => setOpenForm(null) }
    );
  };

  const showCalendarFields = ['calendar', 'calendar_or_usage'].includes(intervalType);
  const showDaysFields = ['days', 'days_or_usage'].includes(intervalType);
  const showUsageFields = ['usage', 'calendar_or_usage', 'days_or_usage'].includes(intervalType);

  return (
    <section className="section">
      <div className="section-header">
        <h2>Maintenance Tasks</h2>
        <button
          className="btn btn-small"
          onClick={() => setOpenForm(showForm ? null : { type: 'task-add' })}
        >
          {showForm ? 'Cancel' : 'Add Task'}
        </button>
      </div>

      {showForm && (
        <form className="task-form" onSubmit={handleSubmit}>
          <div className="form-group">
            <input
              type="text"
              placeholder="Task name (e.g., Oil Change)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
              required
            />
          </div>
          <div className="form-group">
            <input
              type="text"
              placeholder="Description (optional)"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div className="form-group">
            <input
              type="url"
              placeholder="URL (optional)"
              value={taskUrl}
              onChange={(e) => setTaskUrl(e.target.value)}
            />
          </div>
          <div className="form-group">
            <label>Interval Type</label>
            <select
              value={intervalType}
              onChange={(e) => setIntervalType(e.target.value as IntervalType)}
            >
              <option value="once">One-time</option>
              <option value="expiration">Expiration date</option>
              <option value="calendar">Calendar (months)</option>
              <option value="days">Days</option>
              <option value="usage">Usage-based</option>
              <option value="calendar_or_usage">Calendar or Usage</option>
              <option value="days_or_usage">Days or Usage</option>
            </select>
          </div>

          {intervalType === 'once' && (
            <div className="form-group">
              <label>Due Date (optional)</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
          )}

          {intervalType === 'expiration' && (
            <div className="form-group">
              <label>Expiration Date</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                required
              />
            </div>
          )}

          {showCalendarFields && (
            <div className="form-group">
              <label>Every N months</label>
              <input
                type="number"
                min="1"
                placeholder="12"
                value={intervalMonths}
                onChange={(e) => setIntervalMonths(e.target.value)}
              />
            </div>
          )}

          {showDaysFields && (
            <div className="form-group">
              <label>Every N days</label>
              <input
                type="number"
                min="1"
                placeholder="90"
                value={intervalDays}
                onChange={(e) => setIntervalDays(e.target.value)}
              />
            </div>
          )}

          {showUsageFields && (
            <div className="form-row">
              <div className="form-group" style={{ flex: 1 }}>
                <label>Every N</label>
                <input
                  type="number"
                  min="1"
                  step="0.1"
                  placeholder="100"
                  value={intervalUsageValue}
                  onChange={(e) => setIntervalUsageValue(e.target.value)}
                />
              </div>
              <div className="form-group" style={{ flex: 1 }}>
                <label>Unit</label>
                <input
                  type="text"
                  placeholder="hours"
                  value={intervalUsageUnit}
                  onChange={(e) => setIntervalUsageUnit(e.target.value)}
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            className="btn btn-primary"
            disabled={createTask.isPending}
          >
            {createTask.isPending ? 'Adding...' : 'Add Task'}
          </button>
        </form>
      )}

      {tasks && tasks.length > 0 ? (
        <div className="tasks-list">
          {tasks.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              readings={readings}
              effectiveReadings={effectiveReadings}
              openForm={openForm}
              setOpenForm={setOpenForm}
            />
          ))}
        </div>
      ) : (
        !showForm && <p className="empty-text">No tasks yet.</p>
      )}
    </section>
  );
}
