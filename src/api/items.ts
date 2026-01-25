import { Hono } from 'hono';
import { ulid } from 'ulid';
import type { Item, ItemCategory } from '../lib/types';
import { canAccessItem } from './auth';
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

  // For top-level items, filter personal items not owned by user
  // For all items, we need to check the root parent's is_personal flag
  const query = all
    ? `SELECT * FROM items WHERE
       (is_personal = 0 OR created_by = ?)
       ORDER BY created_at DESC`
    : `SELECT * FROM items WHERE parent_id IS NULL
       AND (is_personal = 0 OR created_by = ?)
       ORDER BY created_at DESC`;

  const result = await c.env.DB.prepare(query).bind(userEmail).all<Item>();
  return c.json({ items: result.results });
});

// POST /api/items - Create new item
items.post('/items', async (c) => {
  const body = await c.req.json<{
    name: string;
    category: ItemCategory;
    description?: string;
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

  const id = ulid();
  const now = new Date().toISOString();
  const userEmail = c.get('userEmail');

  // Only top-level items can have location_id and is_personal
  const locationId = body.parent_id ? null : (body.location_id || null);
  const isPersonal = body.parent_id ? 0 : (body.is_personal ? 1 : 0);

  await c.env.DB.prepare(
    `INSERT INTO items (id, parent_id, location_id, is_personal, name, category, description, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      body.parent_id || null,
      locationId,
      isPersonal,
      body.name,
      body.category,
      body.description || null,
      userEmail,
      now,
      now
    )
    .run();

  const item = await c.env.DB.prepare('SELECT * FROM items WHERE id = ?')
    .bind(id)
    .first<Item>();

  return c.json({ item }, 201);
});

// GET /api/items/:id - Get single item
items.get('/items/:id', async (c) => {
  const id = c.req.param('id');
  const userEmail = c.get('userEmail');

  const item = await c.env.DB.prepare('SELECT * FROM items WHERE id = ?')
    .bind(id)
    .first<Item>();

  if (!item) {
    return c.json({ error: 'Item not found' }, 404);
  }

  // Check access for personal items
  if (!await canAccessItem(c.env.DB, id, userEmail)) {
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
    parent_id?: string | null;
    location_id?: string | null;
    is_personal?: boolean;
  }>();

  const existing = await c.env.DB.prepare('SELECT * FROM items WHERE id = ?')
    .bind(id)
    .first<Item>();

  if (!existing) {
    return c.json({ error: 'Item not found' }, 404);
  }

  // Check access for personal items
  if (!await canAccessItem(c.env.DB, id, userEmail)) {
    return c.json({ error: 'Item not found' }, 404);
  }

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

  const updates: string[] = [];
  const values: (string | number | null)[] = [];

  if (body.name !== undefined) {
    updates.push('name = ?');
    values.push(body.name);
  }
  if (body.category !== undefined) {
    updates.push('category = ?');
    values.push(body.category);
  }
  if (body.description !== undefined) {
    updates.push('description = ?');
    values.push(body.description);
  }
  if (body.parent_id !== undefined) {
    updates.push('parent_id = ?');
    values.push(body.parent_id);
  }
  // Only allow location_id and is_personal on top-level items
  if (body.location_id !== undefined && !existing.parent_id) {
    updates.push('location_id = ?');
    values.push(body.location_id);
  }
  if (body.is_personal !== undefined && !existing.parent_id) {
    updates.push('is_personal = ?');
    values.push(body.is_personal ? 1 : 0);
  }

  if (updates.length === 0) {
    return c.json({ item: existing });
  }

  updates.push('updated_at = ?');
  values.push(new Date().toISOString());
  values.push(id);

  await c.env.DB.prepare(
    `UPDATE items SET ${updates.join(', ')} WHERE id = ?`
  )
    .bind(...values)
    .run();

  const item = await c.env.DB.prepare('SELECT * FROM items WHERE id = ?')
    .bind(id)
    .first<Item>();

  return c.json({ item });
});

// DELETE /api/items/:id - Delete item
items.delete('/items/:id', async (c) => {
  const id = c.req.param('id');
  const userEmail = c.get('userEmail');

  const existing = await c.env.DB.prepare('SELECT * FROM items WHERE id = ?')
    .bind(id)
    .first<Item>();

  if (!existing) {
    return c.json({ error: 'Item not found' }, 404);
  }

  // Check access for personal items
  if (!await canAccessItem(c.env.DB, id, userEmail)) {
    return c.json({ error: 'Item not found' }, 404);
  }

  await c.env.DB.prepare('DELETE FROM items WHERE id = ?').bind(id).run();

  return c.json({ success: true });
});

// GET /api/items/:id/children - List child items
items.get('/items/:id/children', async (c) => {
  const id = c.req.param('id');
  const userEmail = c.get('userEmail');

  // Check access for personal items
  if (!await canAccessItem(c.env.DB, id, userEmail)) {
    return c.json({ error: 'Item not found' }, 404);
  }

  const result = await c.env.DB.prepare(
    'SELECT * FROM items WHERE parent_id = ? ORDER BY created_at DESC'
  )
    .bind(id)
    .all<Item>();

  return c.json({ items: result.results });
});

// POST /api/items/:id/children - Create child item
items.post('/items/:id/children', async (c) => {
  const parentId = c.req.param('id');
  const userEmail = c.get('userEmail');

  // Verify parent exists
  const parent = await c.env.DB.prepare('SELECT id FROM items WHERE id = ?')
    .bind(parentId)
    .first();

  if (!parent) {
    return c.json({ error: 'Parent item not found' }, 404);
  }

  // Check access for personal items
  if (!await canAccessItem(c.env.DB, parentId, userEmail)) {
    return c.json({ error: 'Parent item not found' }, 404);
  }

  const body = await c.req.json<{
    name: string;
    category: ItemCategory;
    description?: string;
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

  const id = ulid();
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    `INSERT INTO items (id, parent_id, name, category, description, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(id, parentId, body.name, body.category, body.description || null, userEmail, now, now)
    .run();

  const item = await c.env.DB.prepare('SELECT * FROM items WHERE id = ?')
    .bind(id)
    .first<Item>();

  return c.json({ item }, 201);
});

export default items;
