import { Hono } from 'hono';
import { ulid } from 'ulid';
import type { Task, Completion, IntervalType } from '../lib/types';
import { calculateTaskStatus } from '../lib/status';
import { canAccessItem } from './auth';
import { isValidIntervalType, validateName, validateDescription, validateMeterType } from './validation';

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

// Helper to get the location_id for an item (walks up to root if needed)
async function getItemLocationId(db: D1Database, itemId: string): Promise<string | null> {
  let currentId: string | null = itemId;
  while (currentId) {
    const result: { parent_id: string | null; location_id: string | null } | null = await db.prepare(
      'SELECT parent_id, location_id FROM items WHERE id = ?'
    )
      .bind(currentId)
      .first();

    if (!result) return null;
    if (result.location_id) return result.location_id;
    currentId = result.parent_id;
  }
  return null;
}

// GET /api/tasks - List all tasks across all items
// Returns tasks with status, sorted by urgency (overdue first, then due_soon)
// Optional: ?location_id= to filter by location
// Filters out tasks from personal items not owned by current user
tasks.get('/tasks', async (c) => {
  const locationFilter = c.req.query('location_id');
  const userEmail = c.get('userEmail');

  // Get tasks, optionally filtered by location
  // Also filter out personal items not owned by current user
  let tasksResult;
  if (locationFilter) {
    // Get all top-level items at this location that user can access
    const itemsAtLocation = await c.env.DB.prepare(
      `SELECT id FROM items WHERE location_id = ? AND parent_id IS NULL
       AND (is_personal = 0 OR created_by = ?)`
    )
      .bind(locationFilter, userEmail)
      .all<{ id: string }>();

    if (itemsAtLocation.results.length === 0) {
      return c.json({ tasks: [] });
    }

    // Get all descendant items for these top-level items
    const allItemIds: string[] = [];
    for (const item of itemsAtLocation.results) {
      allItemIds.push(item.id);
      const descendants = await getDescendantIds(c.env.DB, item.id);
      allItemIds.push(...descendants);
    }

    const placeholders = allItemIds.map(() => '?').join(', ');
    tasksResult = await c.env.DB.prepare(
      `SELECT * FROM tasks WHERE item_id IN (${placeholders}) ORDER BY created_at DESC`
    )
      .bind(...allItemIds)
      .all<Task>();
  } else {
    // Get all accessible top-level items
    const accessibleItems = await c.env.DB.prepare(
      `SELECT id FROM items WHERE parent_id IS NULL
       AND (is_personal = 0 OR created_by = ?)`
    )
      .bind(userEmail)
      .all<{ id: string }>();

    if (accessibleItems.results.length === 0) {
      return c.json({ tasks: [] });
    }

    // Get all descendant items for these top-level items
    const allItemIds: string[] = [];
    for (const item of accessibleItems.results) {
      allItemIds.push(item.id);
      const descendants = await getDescendantIds(c.env.DB, item.id);
      allItemIds.push(...descendants);
    }

    const placeholders = allItemIds.map(() => '?').join(', ');
    tasksResult = await c.env.DB.prepare(
      `SELECT * FROM tasks WHERE item_id IN (${placeholders}) ORDER BY created_at DESC`
    )
      .bind(...allItemIds)
      .all<Task>();
  }

  // Get last completion and latest reading for each task to calculate status
  const tasksWithStatus = await Promise.all(
    tasksResult.results.map(async (task) => {
      const lastCompletion = await c.env.DB.prepare(
        'SELECT * FROM completions WHERE task_id = ? ORDER BY completed_at DESC LIMIT 1'
      )
        .bind(task.id)
        .first<Completion>();

      // Get latest reading for the task's item if task has usage interval
      let latestReading: number | null = null;
      if (task.interval_usage_unit) {
        const reading = await c.env.DB.prepare(
          'SELECT value FROM readings WHERE item_id = ? AND meter_type = ? ORDER BY recorded_at DESC LIMIT 1'
        )
          .bind(task.item_id, task.interval_usage_unit)
          .first<{ value: number }>();
        latestReading = reading?.value ?? null;
      }

      // Get item name and personal status for context
      const item = await c.env.DB.prepare(
        'SELECT name, is_personal FROM items WHERE id = ?'
      )
        .bind(task.item_id)
        .first<{ name: string; is_personal: number }>();

      const status = calculateTaskStatus(task, lastCompletion, latestReading);

      return {
        ...task,
        ...status,
        last_completion: lastCompletion || null,
        item_name: item?.name || 'Unknown',
        item_is_personal: Boolean(item?.is_personal),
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

// Helper to get all descendant item IDs recursively
async function getDescendantIds(db: D1Database, itemId: string): Promise<string[]> {
  const ids: string[] = [];
  const queue = [itemId];

  while (queue.length > 0) {
    const currentId = queue.shift()!;
    const children = await db.prepare(
      'SELECT id FROM items WHERE parent_id = ?'
    )
      .bind(currentId)
      .all<{ id: string }>();

    for (const child of children.results) {
      ids.push(child.id);
      queue.push(child.id);
    }
  }

  return ids;
}

// GET /api/items/:itemId/tasks - List tasks for an item
// Use ?tree=true to include tasks from all descendant items
tasks.get('/items/:itemId/tasks', async (c) => {
  const itemId = c.req.param('itemId');
  const userEmail = c.get('userEmail');
  const includeTree = c.req.query('tree') === 'true';

  // Verify item exists
  const item = await c.env.DB.prepare('SELECT id FROM items WHERE id = ?')
    .bind(itemId)
    .first();

  if (!item) {
    return c.json({ error: 'Item not found' }, 404);
  }

  // Check access for personal items
  if (!await canAccessItem(c.env.DB, itemId, userEmail)) {
    return c.json({ error: 'Item not found' }, 404);
  }

  // Get item IDs to query
  const itemIds = [itemId];
  if (includeTree) {
    const descendantIds = await getDescendantIds(c.env.DB, itemId);
    itemIds.push(...descendantIds);
  }

  // Build query for all item IDs
  const placeholders = itemIds.map(() => '?').join(', ');
  const result = await c.env.DB.prepare(
    `SELECT * FROM tasks WHERE item_id IN (${placeholders}) ORDER BY created_at DESC`
  )
    .bind(...itemIds)
    .all<Task>();

  // Get last completion and latest reading for each task to calculate status
  const tasksWithStatus = await Promise.all(
    result.results.map(async (task) => {
      const lastCompletion = await c.env.DB.prepare(
        'SELECT * FROM completions WHERE task_id = ? ORDER BY completed_at DESC LIMIT 1'
      )
        .bind(task.id)
        .first<Completion>();

      // Get latest reading for the task's item if task has usage interval
      let latestReading: number | null = null;
      if (task.interval_usage_unit) {
        const reading = await c.env.DB.prepare(
          'SELECT value FROM readings WHERE item_id = ? AND meter_type = ? ORDER BY recorded_at DESC LIMIT 1'
        )
          .bind(task.item_id, task.interval_usage_unit)
          .first<{ value: number }>();
        latestReading = reading?.value ?? null;
      }

      const status = calculateTaskStatus(task, lastCompletion, latestReading);

      return {
        ...task,
        ...status,
        last_completion: lastCompletion || null,
      };
    })
  );

  return c.json({ tasks: tasksWithStatus });
});

// POST /api/items/:itemId/tasks - Create task for an item
tasks.post('/items/:itemId/tasks', async (c) => {
  const itemId = c.req.param('itemId');
  const userEmail = c.get('userEmail');

  // Verify item exists
  const item = await c.env.DB.prepare('SELECT id FROM items WHERE id = ?')
    .bind(itemId)
    .first();

  if (!item) {
    return c.json({ error: 'Item not found' }, 404);
  }

  // Check access for personal items
  if (!await canAccessItem(c.env.DB, itemId, userEmail)) {
    return c.json({ error: 'Item not found' }, 404);
  }

  const body = await c.req.json<{
    name: string;
    description?: string;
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

  const id = ulid();
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    `INSERT INTO tasks (id, item_id, name, description, interval_type, interval_months, interval_days, interval_usage_value, interval_usage_unit, due_date, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      itemId,
      body.name,
      body.description || null,
      body.interval_type,
      body.interval_months || null,
      body.interval_days || null,
      body.interval_usage_value || null,
      body.interval_usage_unit || null,
      body.due_date || null,
      userEmail,
      now,
      now
    )
    .run();

  const task = await c.env.DB.prepare('SELECT * FROM tasks WHERE id = ?')
    .bind(id)
    .first<Task>();

  return c.json({ task }, 201);
});

// GET /api/tasks/:id - Get single task
tasks.get('/tasks/:id', async (c) => {
  const id = c.req.param('id');
  const userEmail = c.get('userEmail');

  const task = await c.env.DB.prepare('SELECT * FROM tasks WHERE id = ?')
    .bind(id)
    .first<Task>();

  if (!task) {
    return c.json({ error: 'Task not found' }, 404);
  }

  // Check access for personal items
  if (!await canAccessItem(c.env.DB, task.item_id, userEmail)) {
    return c.json({ error: 'Task not found' }, 404);
  }

  // Get last completion
  const lastCompletion = await c.env.DB.prepare(
    'SELECT * FROM completions WHERE task_id = ? ORDER BY completed_at DESC LIMIT 1'
  )
    .bind(id)
    .first<Completion>();

  // Get latest reading if applicable
  let latestReading: number | null = null;
  if (task.interval_usage_unit) {
    const reading = await c.env.DB.prepare(
      'SELECT value FROM readings WHERE item_id = ? AND meter_type = ? ORDER BY recorded_at DESC LIMIT 1'
    )
      .bind(task.item_id, task.interval_usage_unit)
      .first<{ value: number }>();
    latestReading = reading?.value ?? null;
  }

  const status = calculateTaskStatus(task, lastCompletion, latestReading);

  return c.json({
    task: {
      ...task,
      ...status,
      last_completion: lastCompletion || null,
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
    interval_type?: IntervalType;
    interval_months?: number | null;
    interval_days?: number | null;
    interval_usage_value?: number | null;
    interval_usage_unit?: string | null;
    due_date?: string | null;
  }>();

  const existing = await c.env.DB.prepare('SELECT * FROM tasks WHERE id = ?')
    .bind(id)
    .first<Task>();

  if (!existing) {
    return c.json({ error: 'Task not found' }, 404);
  }

  // Check access for personal items
  if (!await canAccessItem(c.env.DB, existing.item_id, userEmail)) {
    return c.json({ error: 'Task not found' }, 404);
  }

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

  const updates: string[] = [];
  const values: (string | number | null)[] = [];

  if (body.name !== undefined) {
    updates.push('name = ?');
    values.push(body.name);
  }
  if (body.description !== undefined) {
    updates.push('description = ?');
    values.push(body.description);
  }
  if (body.interval_type !== undefined) {
    updates.push('interval_type = ?');
    values.push(body.interval_type);
  }
  if (body.interval_months !== undefined) {
    updates.push('interval_months = ?');
    values.push(body.interval_months);
  }
  if (body.interval_days !== undefined) {
    updates.push('interval_days = ?');
    values.push(body.interval_days);
  }
  if (body.interval_usage_value !== undefined) {
    updates.push('interval_usage_value = ?');
    values.push(body.interval_usage_value);
  }
  if (body.interval_usage_unit !== undefined) {
    updates.push('interval_usage_unit = ?');
    values.push(body.interval_usage_unit);
  }
  if (body.due_date !== undefined) {
    updates.push('due_date = ?');
    values.push(body.due_date);
  }

  if (updates.length === 0) {
    return c.json({ task: existing });
  }

  updates.push('updated_at = ?');
  values.push(new Date().toISOString());
  values.push(id);

  await c.env.DB.prepare(`UPDATE tasks SET ${updates.join(', ')} WHERE id = ?`)
    .bind(...values)
    .run();

  const task = await c.env.DB.prepare('SELECT * FROM tasks WHERE id = ?')
    .bind(id)
    .first<Task>();

  return c.json({ task });
});

// DELETE /api/tasks/:id - Delete task
tasks.delete('/tasks/:id', async (c) => {
  const id = c.req.param('id');
  const userEmail = c.get('userEmail');

  const existing = await c.env.DB.prepare('SELECT * FROM tasks WHERE id = ?')
    .bind(id)
    .first<Task>();

  if (!existing) {
    return c.json({ error: 'Task not found' }, 404);
  }

  // Check access for personal items
  if (!await canAccessItem(c.env.DB, existing.item_id, userEmail)) {
    return c.json({ error: 'Task not found' }, 404);
  }

  await c.env.DB.prepare('DELETE FROM tasks WHERE id = ?').bind(id).run();

  return c.json({ success: true });
});

export default tasks;
