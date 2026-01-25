import { Hono } from 'hono';
import { ulid } from 'ulid';
import type { Reading } from '../lib/types';
import { canAccessItem } from './auth';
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

const readings = new Hono<Env>();

// GET /api/items/:itemId/readings - List readings for an item
// Returns the latest reading for each meter type, plus optionally full history
readings.get('/items/:itemId/readings', async (c) => {
  const itemId = c.req.param('itemId');
  const userEmail = c.get('userEmail');
  const history = c.req.query('history') === 'true';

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

  if (history) {
    // Return all readings
    const result = await c.env.DB.prepare(
      'SELECT * FROM readings WHERE item_id = ? ORDER BY recorded_at DESC'
    )
      .bind(itemId)
      .all<Reading>();
    return c.json({ readings: result.results });
  }

  // Return only latest reading per meter type
  const result = await c.env.DB.prepare(`
    SELECT r.* FROM readings r
    INNER JOIN (
      SELECT meter_type, MAX(recorded_at) as max_recorded
      FROM readings
      WHERE item_id = ?
      GROUP BY meter_type
    ) latest ON r.meter_type = latest.meter_type AND r.recorded_at = latest.max_recorded
    WHERE r.item_id = ?
    ORDER BY r.meter_type
  `)
    .bind(itemId, itemId)
    .all<Reading>();

  return c.json({ readings: result.results });
});

// POST /api/items/:itemId/readings - Add a new reading
readings.post('/items/:itemId/readings', async (c) => {
  const itemId = c.req.param('itemId');

  // Verify item exists
  const item = await c.env.DB.prepare('SELECT id FROM items WHERE id = ?')
    .bind(itemId)
    .first();

  if (!item) {
    return c.json({ error: 'Item not found' }, 404);
  }

  // Check access for personal items
  const userEmail = c.get('userEmail');
  if (!await canAccessItem(c.env.DB, itemId, userEmail)) {
    return c.json({ error: 'Item not found' }, 404);
  }

  const body = await c.req.json<{
    meter_type: string;
    value: number;
    recorded_at?: string;
    notes?: string;
  }>();

  if (!body.meter_type || body.value === undefined) {
    return c.json({ error: 'meter_type and value are required' }, 400);
  }

  const meterTypeError = validateMeterType(body.meter_type);
  if (meterTypeError) {
    return c.json({ error: meterTypeError.message }, 400);
  }

  const notesError = validateNotes(body.notes);
  if (notesError) {
    return c.json({ error: notesError.message }, 400);
  }

  // Check min allowed value - can't go below the max completion reading
  // (completions are permanent records, but manual readings can be corrected)
  const maxCompletion = await c.env.DB.prepare(`
    SELECT MAX(c.meter_reading) as max_reading
    FROM completions c
    JOIN tasks t ON c.task_id = t.id
    WHERE t.item_id = ? AND c.meter_type = ?
  `)
    .bind(itemId, body.meter_type)
    .first<{ max_reading: number | null }>();

  const minAllowed = maxCompletion?.max_reading ?? 0;

  if (body.value < minAllowed) {
    return c.json({
      error: `Reading cannot be less than ${minAllowed} (recorded on a task completion)`,
    }, 400);
  }

  const id = ulid();
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    `INSERT INTO readings (id, item_id, meter_type, value, recorded_at, recorded_by, notes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      itemId,
      body.meter_type,
      body.value,
      now, // Always use current time
      userEmail,
      body.notes || null,
      now
    )
    .run();

  const reading = await c.env.DB.prepare('SELECT * FROM readings WHERE id = ?')
    .bind(id)
    .first<Reading>();

  return c.json({ reading }, 201);
});

export default readings;
