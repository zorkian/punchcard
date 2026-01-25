import { Hono } from 'hono';
import type { Reading } from '../lib/types';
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

const readings = new Hono<Env>();

// GET /api/items/:itemId/readings - List readings for an item
// Returns the latest reading for each meter type, plus optionally full history
readings.get('/items/:itemId/readings', async (c) => {
  const itemId = c.req.param('itemId');
  const userEmail = c.get('userEmail');
  const history = c.req.query('history') === 'true';

  const readingList = await db.listReadings(c.env.DB, itemId, userEmail, { history });

  if (readingList === null) {
    return c.json({ error: 'Item not found' }, 404);
  }

  return c.json({ readings: readingList });
});

// POST /api/items/:itemId/readings - Add a new reading
readings.post('/items/:itemId/readings', async (c) => {
  const itemId = c.req.param('itemId');
  const userEmail = c.get('userEmail');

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

  const result = await db.createReading(c.env.DB, itemId, {
    meter_type: body.meter_type,
    value: body.value,
    recorded_at: body.recorded_at,
    notes: body.notes,
  }, userEmail);

  if (result === null) {
    return c.json({ error: 'Item not found' }, 404);
  }

  // Check if result is an error object
  if ('error' in result) {
    return c.json({ error: result.error }, 400);
  }

  return c.json({ reading: result }, 201);
});

export default readings;
