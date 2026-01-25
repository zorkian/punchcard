import { Hono } from 'hono';
import { ulid } from 'ulid';
import type { Completion, Task } from '../lib/types';
import { canAccessItem, getTaskItemId, getCompletionTaskId } from './auth';
import { validateNotes, validateMeterType } from './validation';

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

const completions = new Hono<Env>();

// GET /api/tasks/:taskId/completions - List completions for a task
completions.get('/tasks/:taskId/completions', async (c) => {
  const taskId = c.req.param('taskId');
  const userEmail = c.get('userEmail');

  // Verify task exists and get item_id
  const task = await c.env.DB.prepare('SELECT id, item_id FROM tasks WHERE id = ?')
    .bind(taskId)
    .first<{ id: string; item_id: string }>();

  if (!task) {
    return c.json({ error: 'Task not found' }, 404);
  }

  // Check access for personal items
  if (!await canAccessItem(c.env.DB, task.item_id, userEmail)) {
    return c.json({ error: 'Task not found' }, 404);
  }

  const result = await c.env.DB.prepare(
    'SELECT * FROM completions WHERE task_id = ? ORDER BY completed_at DESC'
  )
    .bind(taskId)
    .all<Completion>();

  return c.json({ completions: result.results });
});

// POST /api/tasks/:taskId/completions - Create completion for a task
completions.post('/tasks/:taskId/completions', async (c) => {
  const taskId = c.req.param('taskId');
  const userEmail = c.get('userEmail');

  // Verify task exists and get item_id
  const task = await c.env.DB.prepare('SELECT * FROM tasks WHERE id = ?')
    .bind(taskId)
    .first<Task>();

  if (!task) {
    return c.json({ error: 'Task not found' }, 404);
  }

  // Check access for personal items
  if (!await canAccessItem(c.env.DB, task.item_id, userEmail)) {
    return c.json({ error: 'Task not found' }, 404);
  }

  const body = await c.req.json<{
    completed_at?: string;
    notes?: string;
    meter_reading?: number;
    meter_type?: string;
  }>();

  const notesError = validateNotes(body.notes);
  if (notesError) {
    return c.json({ error: notesError.message }, 400);
  }

  const meterTypeError = validateMeterType(body.meter_type);
  if (meterTypeError) {
    return c.json({ error: meterTypeError.message }, 400);
  }

  const id = ulid();
  const now = new Date().toISOString();
  const completedAt = body.completed_at || now;

  await c.env.DB.prepare(
    `INSERT INTO completions (id, task_id, completed_at, notes, meter_reading, meter_type, completed_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      taskId,
      completedAt,
      body.notes || null,
      body.meter_reading ?? null,
      body.meter_type || null,
      userEmail,
      now
    )
    .run();

  // If meter reading was provided, update the reading record only if this is a new max
  // (meters only go up - don't overwrite current reading with a lower historical value)
  if (body.meter_reading !== undefined && body.meter_type) {
    const currentMax = await c.env.DB.prepare(
      'SELECT MAX(value) as max_value FROM readings WHERE item_id = ? AND meter_type = ?'
    )
      .bind(task.item_id, body.meter_type)
      .first<{ max_value: number | null }>();

    if (!currentMax || currentMax.max_value === null || body.meter_reading > currentMax.max_value) {
      const readingId = ulid();
      await c.env.DB.prepare(
        `INSERT INTO readings (id, item_id, meter_type, value, recorded_at, recorded_by, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          readingId,
          task.item_id,
          body.meter_type,
          body.meter_reading,
          now, // Always use current time for reading record
          userEmail,
          `Recorded with task completion: ${task.name}`,
          now
        )
        .run();
    }
  }

  const completion = await c.env.DB.prepare(
    'SELECT * FROM completions WHERE id = ?'
  )
    .bind(id)
    .first<Completion>();

  return c.json({ completion }, 201);
});

// GET /api/completions/:id - Get single completion
completions.get('/completions/:id', async (c) => {
  const id = c.req.param('id');
  const userEmail = c.get('userEmail');

  const completion = await c.env.DB.prepare(
    'SELECT * FROM completions WHERE id = ?'
  )
    .bind(id)
    .first<Completion>();

  if (!completion) {
    return c.json({ error: 'Completion not found' }, 404);
  }

  // Check access via task -> item chain
  const itemId = await getTaskItemId(c.env.DB, completion.task_id);
  if (!itemId || !await canAccessItem(c.env.DB, itemId, userEmail)) {
    return c.json({ error: 'Completion not found' }, 404);
  }

  return c.json({ completion });
});

// DELETE /api/completions/:id - Delete completion
completions.delete('/completions/:id', async (c) => {
  const id = c.req.param('id');
  const userEmail = c.get('userEmail');

  const existing = await c.env.DB.prepare(
    'SELECT * FROM completions WHERE id = ?'
  )
    .bind(id)
    .first<Completion>();

  if (!existing) {
    return c.json({ error: 'Completion not found' }, 404);
  }

  // Check access via task -> item chain
  const itemId = await getTaskItemId(c.env.DB, existing.task_id);
  if (!itemId || !await canAccessItem(c.env.DB, itemId, userEmail)) {
    return c.json({ error: 'Completion not found' }, 404);
  }

  await c.env.DB.prepare('DELETE FROM completions WHERE id = ?').bind(id).run();

  return c.json({ success: true });
});

export default completions;
