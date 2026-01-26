import { Hono } from 'hono';
import type { ItemCategory } from '../lib/types';
import * as db from './db';
import { isValidCategory, validateName, validateDescription } from './validation';

type Env = {
  Bindings: {
    DB: D1Database;
    FILES: R2Bucket;
    FILES_PUBLIC_URL: string;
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
// For child items, includes effective_readings with parent values and SMOH (for aircraft)
items.get('/items/:id', async (c) => {
  const id = c.req.param('id');
  const userEmail = c.get('userEmail');

  const item = await db.getItem(c.env.DB, id, userEmail);

  if (!item) {
    return c.json({ error: 'Item not found' }, 404);
  }

  // For child items, include effective readings
  let effective_readings = null;
  if (item.parent_id) {
    effective_readings = await db.getEffectiveReadings(c.env.DB, id, userEmail);
  }

  return c.json({ item, effective_readings });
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

// POST /api/items/:id/thumbnail - Upload thumbnail
items.post('/items/:id/thumbnail', async (c) => {
  const id = c.req.param('id');
  const userEmail = c.get('userEmail');

  // Parse multipart form data
  const formData = await c.req.formData();
  const file = formData.get('file');

  if (!file || !(file instanceof File)) {
    return c.json({ error: 'No file provided' }, 400);
  }

  // Validate file type
  const allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
  if (!allowedTypes.includes(file.type)) {
    return c.json({ error: 'Invalid file type. Allowed: JPEG, PNG, GIF, WebP' }, 400);
  }

  // Validate file size (20MB limit - resizing happens on serve)
  const maxSize = 20 * 1024 * 1024; // 20MB
  if (file.size > maxSize) {
    return c.json({ error: 'File too large. Maximum size is 20MB' }, 400);
  }

  // Generate R2 key
  const ext = file.name.split('.').pop() || 'jpg';
  const r2Key = `thumbnails/${id}/thumbnail.${ext}`;

  // Set thumbnail in database (returns old key if any)
  const result = await db.setItemThumbnail(c.env.DB, id, r2Key, userEmail);

  if (!result) {
    return c.json({ error: 'Item not found' }, 404);
  }

  // Delete old thumbnail from R2 if replacing
  if (result.oldKey) {
    await c.env.FILES.delete(result.oldKey);
  }

  // Upload to R2
  const arrayBuffer = await file.arrayBuffer();
  await c.env.FILES.put(r2Key, arrayBuffer, {
    httpMetadata: {
      contentType: file.type,
    },
  });

  // Return updated item
  const item = await db.getItem(c.env.DB, id, userEmail);
  return c.json({ item });
});

// DELETE /api/items/:id/thumbnail - Remove thumbnail
items.delete('/items/:id/thumbnail', async (c) => {
  const id = c.req.param('id');
  const userEmail = c.get('userEmail');

  const result = await db.deleteItemThumbnail(c.env.DB, id, userEmail);

  if (!result) {
    return c.json({ error: 'Item not found' }, 404);
  }

  // Delete from R2 if there was a thumbnail
  if (result.oldKey) {
    await c.env.FILES.delete(result.oldKey);
  }

  // Return updated item
  const item = await db.getItem(c.env.DB, id, userEmail);
  return c.json({ item });
});

// GET /api/items/:id/thumbnail - Serve thumbnail with optional resizing
// Query params: w (width), h (height) - defaults to 256x256
items.get('/items/:id/thumbnail', async (c) => {
  const id = c.req.param('id');
  const userEmail = c.get('userEmail');

  const item = await db.getItem(c.env.DB, id, userEmail);

  if (!item) {
    return c.json({ error: 'Item not found' }, 404);
  }

  if (!item.thumbnail_r2_key) {
    return c.json({ error: 'No thumbnail' }, 404);
  }

  // Parse size params (default 256x256)
  const width = parseInt(c.req.query('w') || '256');
  const height = parseInt(c.req.query('h') || '256');

  // Clamp dimensions to reasonable range
  const clampedWidth = Math.min(Math.max(width, 32), 2048);
  const clampedHeight = Math.min(Math.max(height, 32), 2048);

  // If no public URL configured, fall back to serving from R2 directly
  if (!c.env.FILES_PUBLIC_URL) {
    const object = await c.env.FILES.get(item.thumbnail_r2_key);
    if (!object) {
      return c.json({ error: 'Thumbnail not found in storage' }, 404);
    }
    const headers = new Headers();
    headers.set('Content-Type', object.httpMetadata?.contentType || 'image/jpeg');
    headers.set('Cache-Control', 'public, max-age=3600');
    return new Response(object.body, { headers });
  }

  // Fetch from R2 public URL with Cloudflare Image Resizing
  const imageUrl = `${c.env.FILES_PUBLIC_URL}/${item.thumbnail_r2_key}`;

  const response = await fetch(imageUrl, {
    cf: {
      image: {
        width: clampedWidth,
        height: clampedHeight,
        fit: 'cover',
        quality: 85,
      },
    },
  });

  if (!response.ok) {
    return c.json({ error: 'Failed to fetch thumbnail' }, 500);
  }

  // Return with caching headers
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'public, max-age=86400'); // 24 hours

  return new Response(response.body, {
    status: response.status,
    headers,
  });
});

// POST /api/items/:id/baseline - Set baseline for SMOH calculation
// Only applicable for child items with aircraft parent
items.post('/items/:id/baseline', async (c) => {
  const id = c.req.param('id');
  const userEmail = c.get('userEmail');

  const body = await c.req.json<{
    meter_type: string;
    value?: number;  // If not provided, uses current parent reading
  }>();

  if (!body.meter_type) {
    return c.json({ error: 'meter_type is required' }, 400);
  }

  const result = await db.setItemBaseline(c.env.DB, id, body.meter_type, userEmail, body.value);

  if (!result) {
    return c.json({ error: 'Item not found or not a child item' }, 404);
  }

  // Return updated effective readings
  const effective_readings = await db.getEffectiveReadings(c.env.DB, id, userEmail);

  return c.json({ baseline: result.baseline, effective_readings });
});

export default items;
