import { Hono } from 'hono';
import type { IntervalType } from '../lib/types';
import { calculateTaskStatus } from '../lib/status';
import * as db from './db';
import { isValidIntervalType, validateName, validateDescription, validateMeterType } from './validation';

/**
 * Check if a task is currently suppressed (snoozed).
 */
function isSuppressed(suppressedUntil: string | null): boolean {
  if (!suppressedUntil) return false;
  return new Date(suppressedUntil) > new Date();
}

type Env = {
  Bindings: {
    DB: D1Database;
    FILES: R2Bucket;
    ENVIRONMENT: string;
  };
  Variables: {
    userEmail: string;
  };
};

const tasks = new Hono<Env>();

// GET /api/tasks - List all tasks across all items
// Returns tasks with status, sorted by urgency (overdue first, then due_soon)
// Optional: ?location_id= to filter by location
// Filters out tasks from personal items not owned by current user
tasks.get('/tasks', async (c) => {
  const locationFilter = c.req.query('location_id');
  const userEmail = c.get('userEmail');

  const taskList = await db.listTasks(c.env.DB, userEmail, {
    locationId: locationFilter || undefined,
  });

  // Get last completion and latest reading for each task to calculate status
  const tasksWithStatus = await Promise.all(
    taskList.map(async (task) => {
      const lastCompletion = await db.getLastCompletion(c.env.DB, task.id);

      // Get effective reading for the task's item if task has usage interval
      // For child items, this uses parent's reading value (NOT SMOH)
      // We always compare against real elapsed hours, not SMOH, because:
      // - SMOH resets on overhaul but maintenance intervals don't
      // - Completions record parent hours, so we compare parent hours
      let latestReading: number | null = null;
      if (task.interval_usage_unit) {
        const effectiveReading = await db.getEffectiveReading(
          c.env.DB,
          task.item_id,
          task.interval_usage_unit
        );
        // Always use parent value for interval comparison
        latestReading = effectiveReading?.value ?? null;
      }

      // Get item name and personal status for context
      const itemInfo = await db.getItemInfo(c.env.DB, task.item_id);

      const status = calculateTaskStatus(task, lastCompletion, latestReading);

      return {
        ...task,
        ...status,
        last_completion: lastCompletion || null,
        item_name: itemInfo?.name || 'Unknown',
        item_is_personal: Boolean(itemInfo?.is_personal),
        is_suppressed: isSuppressed(task.suppressed_until),
      };
    })
  );

  // Sort by urgency: overdue first, then due_soon, then by due_date
  const statusOrder = { overdue: 0, due_soon: 1, never_completed: 2, ok: 3 };
  tasksWithStatus.sort((a, b) => {
    const orderDiff = statusOrder[a.status] - statusOrder[b.status];
    if (orderDiff !== 0) return orderDiff;
    // Within same status, sort by due date (earlier first)
    if (a.due_date && b.due_date) {
      return new Date(a.due_date).getTime() - new Date(b.due_date).getTime();
    }
    return 0;
  });

  return c.json({ tasks: tasksWithStatus });
});

// GET /api/items/:itemId/tasks - List tasks for an item
// Use ?tree=true to include tasks from all descendant items
tasks.get('/items/:itemId/tasks', async (c) => {
  const itemId = c.req.param('itemId');
  const userEmail = c.get('userEmail');
  const includeTree = c.req.query('tree') === 'true';

  // Verify item exists and is accessible
  const item = await db.getItem(c.env.DB, itemId, userEmail);
  if (!item) {
    return c.json({ error: 'Item not found' }, 404);
  }

  const taskList = await db.listTasks(c.env.DB, userEmail, {
    itemId,
    includeTree,
  });

  // Get last completion and latest reading for each task to calculate status
  const tasksWithStatus = await Promise.all(
    taskList.map(async (task) => {
      const lastCompletion = await db.getLastCompletion(c.env.DB, task.id);

      // Get effective reading for the task's item if task has usage interval
      // Always use parent hours (not SMOH) for interval comparison
      let latestReading: number | null = null;
      if (task.interval_usage_unit) {
        const effectiveReading = await db.getEffectiveReading(
          c.env.DB,
          task.item_id,
          task.interval_usage_unit
        );
        latestReading = effectiveReading?.value ?? null;
      }

      const status = calculateTaskStatus(task, lastCompletion, latestReading);

      return {
        ...task,
        ...status,
        last_completion: lastCompletion || null,
        is_suppressed: isSuppressed(task.suppressed_until),
      };
    })
  );

  return c.json({ tasks: tasksWithStatus });
});

// POST /api/items/:itemId/tasks - Create task for an item
tasks.post('/items/:itemId/tasks', async (c) => {
  const itemId = c.req.param('itemId');
  const userEmail = c.get('userEmail');

  const body = await c.req.json<{
    name: string;
    description?: string;
    url?: string;
    interval_type: IntervalType;
    interval_months?: number;
    interval_days?: number;
    interval_usage_value?: number;
    interval_usage_unit?: string;
    due_date?: string;
  }>();

  if (!body.name || !body.interval_type) {
    return c.json({ error: 'name and interval_type are required' }, 400);
  }

  if (!isValidIntervalType(body.interval_type)) {
    return c.json({ error: 'Invalid interval_type' }, 400);
  }

  const nameError = validateName(body.name);
  if (nameError) {
    return c.json({ error: nameError.message }, 400);
  }

  const descError = validateDescription(body.description);
  if (descError) {
    return c.json({ error: descError.message }, 400);
  }

  const meterTypeError = validateMeterType(body.interval_usage_unit);
  if (meterTypeError) {
    return c.json({ error: meterTypeError.message }, 400);
  }

  const task = await db.createTask(c.env.DB, itemId, {
    name: body.name,
    description: body.description,
    url: body.url,
    interval_type: body.interval_type,
    interval_months: body.interval_months,
    interval_days: body.interval_days,
    interval_usage_value: body.interval_usage_value,
    interval_usage_unit: body.interval_usage_unit,
    due_date: body.due_date,
  }, userEmail);

  if (!task) {
    return c.json({ error: 'Item not found' }, 404);
  }

  return c.json({ task }, 201);
});

// GET /api/tasks/:id - Get single task
tasks.get('/tasks/:id', async (c) => {
  const id = c.req.param('id');
  const userEmail = c.get('userEmail');

  const task = await db.getTask(c.env.DB, id, userEmail);

  if (!task) {
    return c.json({ error: 'Task not found' }, 404);
  }

  // Get last completion
  const lastCompletion = await db.getLastCompletion(c.env.DB, id);

  // Get effective reading if applicable (handles inheritance for child items)
  // Always use parent hours for interval comparison, not SMOH
  let latestReading: number | null = null;
  if (task.interval_usage_unit) {
    const effectiveReading = await db.getEffectiveReading(
      c.env.DB,
      task.item_id,
      task.interval_usage_unit
    );
    latestReading = effectiveReading?.value ?? null;
  }

  const status = calculateTaskStatus(task, lastCompletion, latestReading);

  return c.json({
    task: {
      ...task,
      ...status,
      last_completion: lastCompletion || null,
      is_suppressed: isSuppressed(task.suppressed_until),
    },
  });
});

// PATCH /api/tasks/:id - Update task
tasks.patch('/tasks/:id', async (c) => {
  const id = c.req.param('id');
  const userEmail = c.get('userEmail');

  const body = await c.req.json<{
    name?: string;
    description?: string;
    url?: string | null;
    interval_type?: IntervalType;
    interval_months?: number | null;
    interval_days?: number | null;
    interval_usage_value?: number | null;
    interval_usage_unit?: string | null;
    due_date?: string | null;
    suppressed_until?: string | null;
  }>();

  // Validate interval_type if provided
  if (body.interval_type !== undefined && !isValidIntervalType(body.interval_type)) {
    return c.json({ error: 'Invalid interval_type' }, 400);
  }

  // Validate text lengths
  if (body.name !== undefined) {
    const nameError = validateName(body.name);
    if (nameError) {
      return c.json({ error: nameError.message }, 400);
    }
  }
  const descError = validateDescription(body.description);
  if (descError) {
    return c.json({ error: descError.message }, 400);
  }
  const meterTypeError = validateMeterType(body.interval_usage_unit);
  if (meterTypeError) {
    return c.json({ error: meterTypeError.message }, 400);
  }

  const task = await db.updateTask(c.env.DB, id, body, userEmail);

  if (!task) {
    return c.json({ error: 'Task not found' }, 404);
  }

  return c.json({ task });
});

// DELETE /api/tasks/:id - Delete task
tasks.delete('/tasks/:id', async (c) => {
  const id = c.req.param('id');
  const userEmail = c.get('userEmail');

  const deleted = await db.deleteTask(c.env.DB, id, userEmail);

  if (!deleted) {
    return c.json({ error: 'Task not found' }, 404);
  }

  return c.json({ success: true });
});

export default tasks;
