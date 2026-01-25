import { Hono } from 'hono';
import * as db from './db';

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
  const locationList = await db.listLocations(c.env.DB);
  return c.json({ locations: locationList });
});

// POST /api/locations - Create new location
locations.post('/locations', async (c) => {
  const body = await c.req.json<{ name: string }>();

  if (!body.name?.trim()) {
    return c.json({ error: 'name is required' }, 400);
  }

  const location = await db.createLocation(c.env.DB, body.name.trim());
  return c.json({ location }, 201);
});

export default locations;
