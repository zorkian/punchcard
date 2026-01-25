import { Hono } from 'hono';
import * as db from './db';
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

  const completionList = await db.listCompletions(c.env.DB, taskId, userEmail);

  if (completionList === null) {
    return c.json({ error: 'Task not found' }, 404);
  }

  return c.json({ completions: completionList });
});

// POST /api/tasks/:taskId/completions - Create completion for a task
completions.post('/tasks/:taskId/completions', async (c) => {
  const taskId = c.req.param('taskId');
  const userEmail = c.get('userEmail');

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

  const completion = await db.createCompletion(c.env.DB, taskId, {
    completed_at: body.completed_at,
    notes: body.notes,
    meter_reading: body.meter_reading,
    meter_type: body.meter_type,
  }, userEmail);

  if (!completion) {
    return c.json({ error: 'Task not found' }, 404);
  }

  return c.json({ completion }, 201);
});

// GET /api/completions/:id - Get single completion
completions.get('/completions/:id', async (c) => {
  const id = c.req.param('id');
  const userEmail = c.get('userEmail');

  const completion = await db.getCompletion(c.env.DB, id, userEmail);

  if (!completion) {
    return c.json({ error: 'Completion not found' }, 404);
  }

  return c.json({ completion });
});

// DELETE /api/completions/:id - Delete completion
completions.delete('/completions/:id', async (c) => {
  const id = c.req.param('id');
  const userEmail = c.get('userEmail');

  const deleted = await db.deleteCompletion(c.env.DB, id, userEmail);

  if (!deleted) {
    return c.json({ error: 'Completion not found' }, 404);
  }

  return c.json({ success: true });
});

export default completions;
