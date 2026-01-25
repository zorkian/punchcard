import { Hono } from 'hono';
import { ulid } from 'ulid';
import type { Location } from '../lib/types';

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

const locations = new Hono<Env>();

// GET /api/locations - List all locations
locations.get('/locations', async (c) => {
  const result = await c.env.DB.prepare(
    'SELECT * FROM locations ORDER BY name ASC'
  ).all<Location>();
  return c.json({ locations: result.results });
});

// POST /api/locations - Create new location
locations.post('/locations', async (c) => {
  const body = await c.req.json<{ name: string }>();

  if (!body.name?.trim()) {
    return c.json({ error: 'name is required' }, 400);
  }

  const id = ulid();
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    'INSERT INTO locations (id, name, created_at) VALUES (?, ?, ?)'
  )
    .bind(id, body.name.trim(), now)
    .run();

  const location = await c.env.DB.prepare('SELECT * FROM locations WHERE id = ?')
    .bind(id)
    .first<Location>();

  return c.json({ location }, 201);
});

export default locations;
