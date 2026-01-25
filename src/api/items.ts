import { Hono } from 'hono';
import type { ItemCategory } from '../lib/types';
import * as db from './db';
import { isValidCategory, validateName, validateDescription } from './validation';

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

const items = new Hono<Env>();

// GET /api/items - List top-level items (or all with ?all=true)
// Filters out personal items not owned by current user
items.get('/items', async (c) => {
  const all = c.req.query('all') === 'true';
  const userEmail = c.get('userEmail');

  const itemList = await db.listItems(c.env.DB, userEmail, {
    topLevelOnly: !all,
    all,
  });
  return c.json({ items: itemList });
});

// POST /api/items - Create new item
items.post('/items', async (c) => {
  const body = await c.req.json<{
    name: string;
    category: ItemCategory;
    description?: string;
    url?: string;
    parent_id?: string;
    location_id?: string;
    is_personal?: boolean;
  }>();

  if (!body.name || !body.category) {
    return c.json({ error: 'name and category are required' }, 400);
  }

  if (!isValidCategory(body.category)) {
    return c.json({ error: 'Invalid category' }, 400);
  }

  const nameError = validateName(body.name);
  if (nameError) {
    return c.json({ error: nameError.message }, 400);
  }

  const descError = validateDescription(body.description);
  if (descError) {
    return c.json({ error: descError.message }, 400);
  }

  const userEmail = c.get('userEmail');

  const item = await db.createItem(c.env.DB, {
    name: body.name,
    category: body.category,
    description: body.description,
    url: body.url,
    parent_id: body.parent_id,
    location_id: body.location_id,
    is_personal: body.is_personal,
  }, userEmail);

  return c.json({ item }, 201);
});

// GET /api/items/:id - Get single item
items.get('/items/:id', async (c) => {
  const id = c.req.param('id');
  const userEmail = c.get('userEmail');

  const item = await db.getItem(c.env.DB, id, userEmail);

  if (!item) {
    return c.json({ error: 'Item not found' }, 404);
  }

  return c.json({ item });
});

// PATCH /api/items/:id - Update item
items.patch('/items/:id', async (c) => {
  const id = c.req.param('id');
  const userEmail = c.get('userEmail');
  const body = await c.req.json<{
    name?: string;
    category?: ItemCategory;
    description?: string;
    url?: string | null;
    parent_id?: string | null;
    location_id?: string | null;
    is_personal?: boolean;
  }>();

  // Validate category if provided
  if (body.category !== undefined && !isValidCategory(body.category)) {
    return c.json({ error: 'Invalid category' }, 400);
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

  const item = await db.updateItem(c.env.DB, id, body, userEmail);

  if (!item) {
    return c.json({ error: 'Item not found' }, 404);
  }

  return c.json({ item });
});

// DELETE /api/items/:id - Delete item
items.delete('/items/:id', async (c) => {
  const id = c.req.param('id');
  const userEmail = c.get('userEmail');

  const deleted = await db.deleteItem(c.env.DB, id, userEmail);

  if (!deleted) {
    return c.json({ error: 'Item not found' }, 404);
  }

  return c.json({ success: true });
});

// GET /api/items/:id/children - List child items
items.get('/items/:id/children', async (c) => {
  const id = c.req.param('id');
  const userEmail = c.get('userEmail');

  const children = await db.listItemChildren(c.env.DB, id, userEmail);

  if (children === null) {
    return c.json({ error: 'Item not found' }, 404);
  }

  return c.json({ items: children });
});

// POST /api/items/:id/children - Create child item
items.post('/items/:id/children', async (c) => {
  const parentId = c.req.param('id');
  const userEmail = c.get('userEmail');

  const body = await c.req.json<{
    name: string;
    category: ItemCategory;
    description?: string;
    url?: string;
  }>();

  if (!body.name || !body.category) {
    return c.json({ error: 'name and category are required' }, 400);
  }

  if (!isValidCategory(body.category)) {
    return c.json({ error: 'Invalid category' }, 400);
  }

  const nameError = validateName(body.name);
  if (nameError) {
    return c.json({ error: nameError.message }, 400);
  }

  const descError = validateDescription(body.description);
  if (descError) {
    return c.json({ error: descError.message }, 400);
  }

  const item = await db.createChildItem(c.env.DB, parentId, {
    name: body.name,
    category: body.category,
    description: body.description,
    url: body.url,
  }, userEmail);

  if (!item) {
    return c.json({ error: 'Parent item not found' }, 404);
  }

  return c.json({ item }, 201);
});

export default items;
