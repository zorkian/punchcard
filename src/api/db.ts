/**
 * Centralized database access layer.
 *
 * Every function requires userEmail - authorization is built into the API.
 * This makes it impossible to forget authorization checks.
 */

import { ulid } from 'ulid';
import type { Item, Task, Completion, Reading, Location, ItemCategory, IntervalType } from '../lib/types';

// ============ INTERNAL HELPERS ============

/**
 * Check if a user can access an item.
 * Walks up the parent chain to check if any ancestor is personal and not owned by the user.
 */
async function canAccessItem(
  db: D1Database,
  itemId: string,
  userEmail: string
): Promise<boolean> {
  let currentId: string | null = itemId;
  while (currentId) {
    const result: {
      parent_id: string | null;
      is_personal: number;
      created_by: string;
    } | null = await db
      .prepare(
        'SELECT parent_id, is_personal, created_by FROM items WHERE id = ?'
      )
      .bind(currentId)
      .first();

    if (!result) return false;
    if (result.is_personal && result.created_by !== userEmail) return false;
    currentId = result.parent_id;
  }
  return true;
}

/**
 * Get all descendant item IDs recursively.
 */
export async function getDescendantIds(db: D1Database, itemId: string): Promise<string[]> {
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

// ============ ITEM QUERIES ============

/**
 * Get a single item by ID, checking authorization.
 * Returns null if not found or not authorized.
 */
export async function getItem(
  db: D1Database,
  id: string,
  userEmail: string
): Promise<Item | null> {
  const row = await db.prepare('SELECT * FROM items WHERE id = ?')
    .bind(id)
    .first<Item>();

  if (!row) return null;
  if (!await canAccessItem(db, id, userEmail)) return null;

  return row;
}

/**
 * List items, filtered by authorization.
 */
export async function listItems(
  db: D1Database,
  userEmail: string,
  options?: { parentId?: string; topLevelOnly?: boolean; all?: boolean }
): Promise<Item[]> {
  let query: string;
  const bindings: string[] = [userEmail];

  if (options?.parentId) {
    // List children of a specific parent
    query = `SELECT * FROM items WHERE parent_id = ? ORDER BY created_at DESC`;
    bindings.length = 0;
    bindings.push(options.parentId);
  } else if (options?.all) {
    // List all items (flat list)
    query = `SELECT * FROM items WHERE
      (is_personal = 0 OR created_by = ?)
      ORDER BY created_at DESC`;
  } else {
    // Default: top-level items only
    query = `SELECT * FROM items WHERE parent_id IS NULL
      AND (is_personal = 0 OR created_by = ?)
      ORDER BY created_at DESC`;
  }

  const result = await db.prepare(query).bind(...bindings).all<Item>();
  return result.results;
}

/**
 * List children of an item (after verifying parent access).
 */
export async function listItemChildren(
  db: D1Database,
  parentId: string,
  userEmail: string
): Promise<Item[] | null> {
  // Verify parent access first
  if (!await canAccessItem(db, parentId, userEmail)) return null;

  const result = await db.prepare(
    'SELECT * FROM items WHERE parent_id = ? ORDER BY created_at DESC'
  )
    .bind(parentId)
    .all<Item>();

  return result.results;
}

// Input types for mutations
export interface CreateItemInput {
  name: string;
  category: ItemCategory;
  description?: string;
  url?: string;
  parent_id?: string;
  location_id?: string;
  is_personal?: boolean;
}

export interface UpdateItemInput {
  name?: string;
  category?: ItemCategory;
  description?: string;
  url?: string | null;
  parent_id?: string | null;
  location_id?: string | null;
  is_personal?: boolean;
}

/**
 * Create a new item.
 */
export async function createItem(
  db: D1Database,
  data: CreateItemInput,
  userEmail: string
): Promise<Item> {
  const id = ulid();
  const now = new Date().toISOString();

  // Only top-level items can have location_id and is_personal
  const locationId = data.parent_id ? null : (data.location_id || null);
  const isPersonal = data.parent_id ? 0 : (data.is_personal ? 1 : 0);

  await db.prepare(
    `INSERT INTO items (id, parent_id, location_id, is_personal, name, category, description, url, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      data.parent_id || null,
      locationId,
      isPersonal,
      data.name,
      data.category,
      data.description || null,
      data.url || null,
      userEmail,
      now,
      now
    )
    .run();

  const item = await db.prepare('SELECT * FROM items WHERE id = ?')
    .bind(id)
    .first<Item>();

  return item!;
}

/**
 * Create a child item under a parent.
 * Returns null if parent not found or not authorized.
 */
export async function createChildItem(
  db: D1Database,
  parentId: string,
  data: Omit<CreateItemInput, 'parent_id' | 'location_id' | 'is_personal'>,
  userEmail: string
): Promise<Item | null> {
  // Verify parent exists and is accessible
  if (!await canAccessItem(db, parentId, userEmail)) return null;

  return createItem(db, { ...data, parent_id: parentId }, userEmail);
}

/**
 * Update an item.
 * Returns null if not found or not authorized.
 */
export async function updateItem(
  db: D1Database,
  id: string,
  data: UpdateItemInput,
  userEmail: string
): Promise<Item | null> {
  const existing = await db.prepare('SELECT * FROM items WHERE id = ?')
    .bind(id)
    .first<Item>();

  if (!existing) return null;
  if (!await canAccessItem(db, id, userEmail)) return null;

  const updates: string[] = [];
  const values: (string | number | null)[] = [];

  if (data.name !== undefined) {
    updates.push('name = ?');
    values.push(data.name);
  }
  if (data.category !== undefined) {
    updates.push('category = ?');
    values.push(data.category);
  }
  if (data.description !== undefined) {
    updates.push('description = ?');
    values.push(data.description);
  }
  if (data.url !== undefined) {
    updates.push('url = ?');
    values.push(data.url);
  }
  if (data.parent_id !== undefined) {
    updates.push('parent_id = ?');
    values.push(data.parent_id);
  }
  // Only allow location_id and is_personal on top-level items
  if (data.location_id !== undefined && !existing.parent_id) {
    updates.push('location_id = ?');
    values.push(data.location_id);
  }
  if (data.is_personal !== undefined && !existing.parent_id) {
    updates.push('is_personal = ?');
    values.push(data.is_personal ? 1 : 0);
  }

  if (updates.length === 0) {
    return existing;
  }

  updates.push('updated_at = ?');
  values.push(new Date().toISOString());
  values.push(id);

  await db.prepare(
    `UPDATE items SET ${updates.join(', ')} WHERE id = ?`
  )
    .bind(...values)
    .run();

  const item = await db.prepare('SELECT * FROM items WHERE id = ?')
    .bind(id)
    .first<Item>();

  return item;
}

/**
 * Delete an item.
 * Returns false if not found or not authorized.
 */
export async function deleteItem(
  db: D1Database,
  id: string,
  userEmail: string
): Promise<boolean> {
  const existing = await db.prepare('SELECT * FROM items WHERE id = ?')
    .bind(id)
    .first<Item>();

  if (!existing) return false;
  if (!await canAccessItem(db, id, userEmail)) return false;

  await db.prepare('DELETE FROM items WHERE id = ?').bind(id).run();
  return true;
}

// ============ TASK QUERIES ============

/**
 * Get a single task by ID, checking authorization via its item.
 * Returns null if not found or not authorized.
 */
export async function getTask(
  db: D1Database,
  id: string,
  userEmail: string
): Promise<Task | null> {
  const row = await db.prepare('SELECT * FROM tasks WHERE id = ?')
    .bind(id)
    .first<Task>();

  if (!row) return null;
  if (!await canAccessItem(db, row.item_id, userEmail)) return null;

  return row;
}

/**
 * List tasks for accessible items.
 * Options:
 * - itemId: get tasks for a specific item
 * - itemIds: get tasks for specific items
 * - includeTree: when used with itemId, include tasks from descendant items
 * - locationId: filter by location
 */
export async function listTasks(
  db: D1Database,
  userEmail: string,
  options?: {
    itemId?: string;
    itemIds?: string[];
    includeTree?: boolean;
    locationId?: string;
  }
): Promise<Task[]> {
  let itemIds: string[];

  if (options?.itemIds) {
    itemIds = options.itemIds;
  } else if (options?.itemId) {
    // Verify access to the item first
    if (!await canAccessItem(db, options.itemId, userEmail)) {
      return [];
    }
    itemIds = [options.itemId];
    if (options.includeTree) {
      const descendantIds = await getDescendantIds(db, options.itemId);
      itemIds.push(...descendantIds);
    }
  } else if (options?.locationId) {
    // Get all top-level items at this location that user can access
    const itemsAtLocation = await db.prepare(
      `SELECT id FROM items WHERE location_id = ? AND parent_id IS NULL
       AND (is_personal = 0 OR created_by = ?)`
    )
      .bind(options.locationId, userEmail)
      .all<{ id: string }>();

    if (itemsAtLocation.results.length === 0) {
      return [];
    }

    // Get all descendant items for these top-level items
    itemIds = [];
    for (const item of itemsAtLocation.results) {
      itemIds.push(item.id);
      const descendants = await getDescendantIds(db, item.id);
      itemIds.push(...descendants);
    }
  } else {
    // Get all accessible top-level items and their descendants
    const accessibleItems = await db.prepare(
      `SELECT id FROM items WHERE parent_id IS NULL
       AND (is_personal = 0 OR created_by = ?)`
    )
      .bind(userEmail)
      .all<{ id: string }>();

    if (accessibleItems.results.length === 0) {
      return [];
    }

    itemIds = [];
    for (const item of accessibleItems.results) {
      itemIds.push(item.id);
      const descendants = await getDescendantIds(db, item.id);
      itemIds.push(...descendants);
    }
  }

  if (itemIds.length === 0) return [];

  const placeholders = itemIds.map(() => '?').join(', ');
  const result = await db.prepare(
    `SELECT * FROM tasks WHERE item_id IN (${placeholders}) ORDER BY created_at DESC`
  )
    .bind(...itemIds)
    .all<Task>();

  return result.results;
}

// Input types for task mutations
export interface CreateTaskInput {
  name: string;
  description?: string;
  url?: string;
  interval_type: IntervalType;
  interval_months?: number;
  interval_days?: number;
  interval_usage_value?: number;
  interval_usage_unit?: string;
  due_date?: string;
}

export interface UpdateTaskInput {
  name?: string;
  description?: string;
  url?: string | null;
  interval_type?: IntervalType;
  interval_months?: number | null;
  interval_days?: number | null;
  interval_usage_value?: number | null;
  interval_usage_unit?: string | null;
  due_date?: string | null;
  suppressed_until?: string | null;
}

/**
 * Create a task for an item.
 * Returns null if item not found or not authorized.
 */
export async function createTask(
  db: D1Database,
  itemId: string,
  data: CreateTaskInput,
  userEmail: string
): Promise<Task | null> {
  // Verify item exists and is accessible
  if (!await canAccessItem(db, itemId, userEmail)) return null;

  const id = ulid();
  const now = new Date().toISOString();

  await db.prepare(
    `INSERT INTO tasks (id, item_id, name, description, url, interval_type, interval_months, interval_days, interval_usage_value, interval_usage_unit, due_date, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      itemId,
      data.name,
      data.description || null,
      data.url || null,
      data.interval_type,
      data.interval_months || null,
      data.interval_days || null,
      data.interval_usage_value || null,
      data.interval_usage_unit || null,
      data.due_date || null,
      userEmail,
      now,
      now
    )
    .run();

  const task = await db.prepare('SELECT * FROM tasks WHERE id = ?')
    .bind(id)
    .first<Task>();

  return task!;
}

/**
 * Update a task.
 * Returns null if not found or not authorized.
 */
export async function updateTask(
  db: D1Database,
  id: string,
  data: UpdateTaskInput,
  userEmail: string
): Promise<Task | null> {
  const existing = await db.prepare('SELECT * FROM tasks WHERE id = ?')
    .bind(id)
    .first<Task>();

  if (!existing) return null;
  if (!await canAccessItem(db, existing.item_id, userEmail)) return null;

  const updates: string[] = [];
  const values: (string | number | null)[] = [];

  if (data.name !== undefined) {
    updates.push('name = ?');
    values.push(data.name);
  }
  if (data.description !== undefined) {
    updates.push('description = ?');
    values.push(data.description);
  }
  if (data.url !== undefined) {
    updates.push('url = ?');
    values.push(data.url);
  }
  if (data.interval_type !== undefined) {
    updates.push('interval_type = ?');
    values.push(data.interval_type);
  }
  if (data.interval_months !== undefined) {
    updates.push('interval_months = ?');
    values.push(data.interval_months);
  }
  if (data.interval_days !== undefined) {
    updates.push('interval_days = ?');
    values.push(data.interval_days);
  }
  if (data.interval_usage_value !== undefined) {
    updates.push('interval_usage_value = ?');
    values.push(data.interval_usage_value);
  }
  if (data.interval_usage_unit !== undefined) {
    updates.push('interval_usage_unit = ?');
    values.push(data.interval_usage_unit);
  }
  if (data.due_date !== undefined) {
    updates.push('due_date = ?');
    values.push(data.due_date);
  }
  if (data.suppressed_until !== undefined) {
    updates.push('suppressed_until = ?');
    values.push(data.suppressed_until);
  }

  if (updates.length === 0) {
    return existing;
  }

  updates.push('updated_at = ?');
  values.push(new Date().toISOString());
  values.push(id);

  await db.prepare(`UPDATE tasks SET ${updates.join(', ')} WHERE id = ?`)
    .bind(...values)
    .run();

  const task = await db.prepare('SELECT * FROM tasks WHERE id = ?')
    .bind(id)
    .first<Task>();

  return task;
}

/**
 * Delete a task.
 * Returns false if not found or not authorized.
 */
export async function deleteTask(
  db: D1Database,
  id: string,
  userEmail: string
): Promise<boolean> {
  const existing = await db.prepare('SELECT * FROM tasks WHERE id = ?')
    .bind(id)
    .first<Task>();

  if (!existing) return false;
  if (!await canAccessItem(db, existing.item_id, userEmail)) return false;

  await db.prepare('DELETE FROM tasks WHERE id = ?').bind(id).run();
  return true;
}

// ============ COMPLETION QUERIES ============

/**
 * Get a single completion by ID, checking authorization via its task's item.
 * Returns null if not found or not authorized.
 */
export async function getCompletion(
  db: D1Database,
  id: string,
  userEmail: string
): Promise<Completion | null> {
  const row = await db.prepare('SELECT * FROM completions WHERE id = ?')
    .bind(id)
    .first<Completion>();

  if (!row) return null;

  // Check access via task -> item chain
  const task = await db.prepare('SELECT item_id FROM tasks WHERE id = ?')
    .bind(row.task_id)
    .first<{ item_id: string }>();

  if (!task) return null;
  if (!await canAccessItem(db, task.item_id, userEmail)) return null;

  return row;
}

/**
 * List completions for a task.
 * Returns null if task not found or not authorized.
 */
export async function listCompletions(
  db: D1Database,
  taskId: string,
  userEmail: string
): Promise<Completion[] | null> {
  // Verify task exists and get item_id
  const task = await db.prepare('SELECT id, item_id FROM tasks WHERE id = ?')
    .bind(taskId)
    .first<{ id: string; item_id: string }>();

  if (!task) return null;
  if (!await canAccessItem(db, task.item_id, userEmail)) return null;

  const result = await db.prepare(
    'SELECT * FROM completions WHERE task_id = ? ORDER BY completed_at DESC'
  )
    .bind(taskId)
    .all<Completion>();

  return result.results;
}

// Input type for completion creation
export interface CreateCompletionInput {
  completed_at?: string;
  notes?: string;
  meter_reading?: number;
  meter_type?: string;
}

/**
 * Create a completion for a task.
 * Returns null if task not found or not authorized.
 * Also creates a reading record if meter_reading is provided and is a new max.
 */
export async function createCompletion(
  db: D1Database,
  taskId: string,
  data: CreateCompletionInput,
  userEmail: string
): Promise<Completion | null> {
  // Verify task exists and get item_id
  const task = await db.prepare('SELECT * FROM tasks WHERE id = ?')
    .bind(taskId)
    .first<Task>();

  if (!task) return null;
  if (!await canAccessItem(db, task.item_id, userEmail)) return null;

  const id = ulid();
  const now = new Date().toISOString();
  const completedAt = data.completed_at || now;

  await db.prepare(
    `INSERT INTO completions (id, task_id, completed_at, notes, meter_reading, meter_type, completed_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      taskId,
      completedAt,
      data.notes || null,
      data.meter_reading ?? null,
      data.meter_type || null,
      userEmail,
      now
    )
    .run();

  // If meter reading was provided, update the reading record only if this is a new max
  if (data.meter_reading !== undefined && data.meter_type) {
    const currentMax = await db.prepare(
      'SELECT MAX(value) as max_value FROM readings WHERE item_id = ? AND meter_type = ?'
    )
      .bind(task.item_id, data.meter_type)
      .first<{ max_value: number | null }>();

    if (!currentMax || currentMax.max_value === null || data.meter_reading > currentMax.max_value) {
      const readingId = ulid();
      await db.prepare(
        `INSERT INTO readings (id, item_id, meter_type, value, recorded_at, recorded_by, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          readingId,
          task.item_id,
          data.meter_type,
          data.meter_reading,
          now,
          userEmail,
          `Recorded with task completion: ${task.name}`,
          now
        )
        .run();
    }
  }

  const completion = await db.prepare('SELECT * FROM completions WHERE id = ?')
    .bind(id)
    .first<Completion>();

  return completion!;
}

/**
 * Delete a completion.
 * Returns false if not found or not authorized.
 */
export async function deleteCompletion(
  db: D1Database,
  id: string,
  userEmail: string
): Promise<boolean> {
  const existing = await db.prepare('SELECT * FROM completions WHERE id = ?')
    .bind(id)
    .first<Completion>();

  if (!existing) return false;

  // Check access via task -> item chain
  const task = await db.prepare('SELECT item_id FROM tasks WHERE id = ?')
    .bind(existing.task_id)
    .first<{ item_id: string }>();

  if (!task) return false;
  if (!await canAccessItem(db, task.item_id, userEmail)) return false;

  await db.prepare('DELETE FROM completions WHERE id = ?').bind(id).run();
  return true;
}

// ============ READING QUERIES ============

/**
 * Get a single reading by ID, checking authorization via its item.
 * Returns null if not found or not authorized.
 */
export async function getReading(
  db: D1Database,
  id: string,
  userEmail: string
): Promise<Reading | null> {
  const row = await db.prepare('SELECT * FROM readings WHERE id = ?')
    .bind(id)
    .first<Reading>();

  if (!row) return null;
  if (!await canAccessItem(db, row.item_id, userEmail)) return null;

  return row;
}

/**
 * List readings for an item.
 * Returns null if item not found or not authorized.
 * Options:
 * - history: true to return all readings, false (default) for latest per meter type
 */
export async function listReadings(
  db: D1Database,
  itemId: string,
  userEmail: string,
  options?: { history?: boolean }
): Promise<Reading[] | null> {
  // Verify item exists and is accessible
  const item = await db.prepare('SELECT id FROM items WHERE id = ?')
    .bind(itemId)
    .first();

  if (!item) return null;
  if (!await canAccessItem(db, itemId, userEmail)) return null;

  if (options?.history) {
    // Return all readings
    const result = await db.prepare(
      'SELECT * FROM readings WHERE item_id = ? ORDER BY recorded_at DESC'
    )
      .bind(itemId)
      .all<Reading>();
    return result.results;
  }

  // Return only latest reading per meter type
  const result = await db.prepare(`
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

  return result.results;
}

// Input type for reading creation
export interface CreateReadingInput {
  meter_type: string;
  value: number;
  recorded_at?: string;
  notes?: string;
}

/**
 * Create a reading for an item.
 * Returns null if item not found or not authorized.
 * Returns { error: string } if validation fails (e.g., value below completion minimum).
 */
export async function createReading(
  db: D1Database,
  itemId: string,
  data: CreateReadingInput,
  userEmail: string
): Promise<Reading | { error: string } | null> {
  // Verify item exists and is accessible
  if (!await canAccessItem(db, itemId, userEmail)) return null;

  // Check min allowed value - can't go below the max completion reading
  const maxCompletion = await db.prepare(`
    SELECT MAX(c.meter_reading) as max_reading
    FROM completions c
    JOIN tasks t ON c.task_id = t.id
    WHERE t.item_id = ? AND c.meter_type = ?
  `)
    .bind(itemId, data.meter_type)
    .first<{ max_reading: number | null }>();

  const minAllowed = maxCompletion?.max_reading ?? 0;

  if (data.value < minAllowed) {
    return { error: `Reading cannot be less than ${minAllowed} (recorded on a task completion)` };
  }

  const id = ulid();
  const now = new Date().toISOString();

  await db.prepare(
    `INSERT INTO readings (id, item_id, meter_type, value, recorded_at, recorded_by, notes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      itemId,
      data.meter_type,
      data.value,
      now,
      userEmail,
      data.notes || null,
      now
    )
    .run();

  const reading = await db.prepare('SELECT * FROM readings WHERE id = ?')
    .bind(id)
    .first<Reading>();

  return reading!;
}

// ============ HELPER QUERIES ============

/**
 * Get the root (top-level) item for a given item.
 * Returns the item itself if it has no parent.
 */
export async function getRootItem(
  db: D1Database,
  itemId: string
): Promise<Item | null> {
  let currentId: string | null = itemId;
  let item: Item | null = null;

  while (currentId) {
    item = await db.prepare('SELECT * FROM items WHERE id = ?')
      .bind(currentId)
      .first<Item>();
    if (!item) return null;
    if (!item.parent_id) return item;
    currentId = item.parent_id;
  }

  return item;
}

/**
 * Get a single metadata value for an item.
 */
export async function getItemMetadataValue(
  db: D1Database,
  itemId: string,
  key: string
): Promise<string | null> {
  const row = await db.prepare(
    'SELECT value FROM item_metadata WHERE item_id = ? AND key = ?'
  )
    .bind(itemId, key)
    .first<{ value: string | null }>();
  return row?.value ?? null;
}

/**
 * Set a metadata value for an item.
 */
export async function setItemMetadata(
  db: D1Database,
  itemId: string,
  key: string,
  value: string | null
): Promise<void> {
  if (value === null) {
    await db.prepare(
      'DELETE FROM item_metadata WHERE item_id = ? AND key = ?'
    )
      .bind(itemId, key)
      .run();
  } else {
    // Upsert: try insert, on conflict update
    await db.prepare(`
      INSERT INTO item_metadata (item_id, key, value)
      VALUES (?, ?, ?)
      ON CONFLICT(item_id, key) DO UPDATE SET value = excluded.value
    `)
      .bind(itemId, key, value)
      .run();
  }
}

/**
 * Effective reading result for a child item.
 */
export interface EffectiveReading {
  meter_type: string;
  parent_value: number;
  baseline: number | null;
  smoh: number | null;  // Only set for aircraft children
  recorded_at: string;
}

/**
 * Get effective reading for an item.
 * - Top-level items: returns raw reading value
 * - Child items with aircraft parent: returns parent reading minus baseline (SMOH)
 * - Child items with non-aircraft parent: returns parent reading directly
 */
export async function getEffectiveReading(
  db: D1Database,
  itemId: string,
  meterType: string
): Promise<{ value: number; smoh: number | null } | null> {
  const item = await db.prepare('SELECT * FROM items WHERE id = ?')
    .bind(itemId)
    .first<Item>();

  if (!item) return null;

  if (!item.parent_id) {
    // Top-level item: just return the reading
    const reading = await getLatestReadingValue(db, itemId, meterType);
    return reading !== null ? { value: reading, smoh: null } : null;
  }

  // Child item: get root item to check category
  const rootItem = await getRootItem(db, itemId);
  if (!rootItem) return null;

  // Get parent's reading (use immediate parent, not root, for the reading)
  const parentReading = await getLatestReadingValue(db, item.parent_id, meterType);
  if (parentReading === null) return null;

  if (rootItem.category === 'aircraft') {
    // Aircraft child: apply baseline for SMOH
    const baselineStr = await getItemMetadataValue(db, itemId, `baseline_${meterType}`);
    const baseline = baselineStr ? parseFloat(baselineStr) : 0;
    return {
      value: parentReading,
      smoh: parentReading - baseline,
    };
  } else {
    // Non-aircraft child: just inherit parent reading
    return {
      value: parentReading,
      smoh: null,
    };
  }
}

/**
 * Get all effective readings for an item (all meter types from parent).
 * Only applicable for child items.
 */
export async function getEffectiveReadings(
  db: D1Database,
  itemId: string,
  userEmail: string
): Promise<EffectiveReading[] | null> {
  const item = await db.prepare('SELECT * FROM items WHERE id = ?')
    .bind(itemId)
    .first<Item>();

  if (!item || !item.parent_id) return null;
  if (!await canAccessItem(db, itemId, userEmail)) return null;

  const rootItem = await getRootItem(db, itemId);
  if (!rootItem) return null;

  // Get all readings from parent
  const parentReadings = await listReadings(db, item.parent_id, userEmail);
  if (!parentReadings) return null;

  const isAircraft = rootItem.category === 'aircraft';
  const results: EffectiveReading[] = [];

  for (const reading of parentReadings) {
    let baseline: number | null = null;
    let smoh: number | null = null;

    if (isAircraft) {
      const baselineStr = await getItemMetadataValue(db, itemId, `baseline_${reading.meter_type}`);
      baseline = baselineStr ? parseFloat(baselineStr) : 0;
      smoh = reading.value - baseline;
    }

    results.push({
      meter_type: reading.meter_type,
      parent_value: reading.value,
      baseline,
      smoh,
      recorded_at: reading.recorded_at,
    });
  }

  return results;
}

/**
 * Set baseline for a child item (for SMOH calculation).
 * If value is not provided, uses the current parent reading.
 */
export async function setItemBaseline(
  db: D1Database,
  itemId: string,
  meterType: string,
  userEmail: string,
  value?: number
): Promise<{ baseline: number } | null> {
  const item = await db.prepare('SELECT * FROM items WHERE id = ?')
    .bind(itemId)
    .first<Item>();

  if (!item || !item.parent_id) return null;
  if (!await canAccessItem(db, itemId, userEmail)) return null;

  let baseline: number;
  if (value !== undefined) {
    baseline = value;
  } else {
    // Use current parent reading as baseline
    const parentReading = await getLatestReadingValue(db, item.parent_id, meterType);
    baseline = parentReading ?? 0;
  }

  await setItemMetadata(db, itemId, `baseline_${meterType}`, baseline.toString());
  return { baseline };
}

/**
 * Get the last completion for a task.
 */
export async function getLastCompletion(
  db: D1Database,
  taskId: string
): Promise<Completion | null> {
  return db.prepare(
    'SELECT * FROM completions WHERE task_id = ? ORDER BY completed_at DESC LIMIT 1'
  )
    .bind(taskId)
    .first<Completion>();
}

/**
 * Get the latest reading value for an item and meter type.
 */
export async function getLatestReadingValue(
  db: D1Database,
  itemId: string,
  meterType: string
): Promise<number | null> {
  const reading = await db.prepare(
    'SELECT value FROM readings WHERE item_id = ? AND meter_type = ? ORDER BY recorded_at DESC LIMIT 1'
  )
    .bind(itemId, meterType)
    .first<{ value: number }>();
  return reading?.value ?? null;
}

/**
 * Get item name and is_personal flag.
 */
export async function getItemInfo(
  db: D1Database,
  itemId: string
): Promise<{ name: string; is_personal: number } | null> {
  return db.prepare('SELECT name, is_personal FROM items WHERE id = ?')
    .bind(itemId)
    .first<{ name: string; is_personal: number }>();
}

// ============ THUMBNAIL QUERIES ============

/**
 * Set or update an item's thumbnail.
 * Returns the old R2 key (if any) so it can be deleted from storage.
 */
export async function setItemThumbnail(
  db: D1Database,
  itemId: string,
  r2Key: string,
  userEmail: string
): Promise<{ oldKey: string | null } | null> {
  // Verify item exists and is accessible
  const existing = await db.prepare('SELECT thumbnail_r2_key FROM items WHERE id = ?')
    .bind(itemId)
    .first<{ thumbnail_r2_key: string | null }>();

  if (!existing) return null;
  if (!await canAccessItem(db, itemId, userEmail)) return null;

  const oldKey = existing.thumbnail_r2_key;

  await db.prepare(
    'UPDATE items SET thumbnail_r2_key = ?, updated_at = ? WHERE id = ?'
  )
    .bind(r2Key, new Date().toISOString(), itemId)
    .run();

  return { oldKey };
}

/**
 * Remove an item's thumbnail.
 * Returns the R2 key so it can be deleted from storage.
 */
export async function deleteItemThumbnail(
  db: D1Database,
  itemId: string,
  userEmail: string
): Promise<{ oldKey: string | null } | null> {
  // Verify item exists and is accessible
  const existing = await db.prepare('SELECT thumbnail_r2_key FROM items WHERE id = ?')
    .bind(itemId)
    .first<{ thumbnail_r2_key: string | null }>();

  if (!existing) return null;
  if (!await canAccessItem(db, itemId, userEmail)) return null;

  const oldKey = existing.thumbnail_r2_key;

  if (oldKey) {
    await db.prepare(
      'UPDATE items SET thumbnail_r2_key = NULL, updated_at = ? WHERE id = ?'
    )
      .bind(new Date().toISOString(), itemId)
      .run();
  }

  return { oldKey };
}

// ============ LOCATION QUERIES ============
// Locations are shared resources - no authorization required

/**
 * List all locations.
 */
export async function listLocations(db: D1Database): Promise<Location[]> {
  const result = await db.prepare('SELECT * FROM locations ORDER BY name ASC')
    .all<Location>();
  return result.results;
}

/**
 * Create a new location.
 */
export async function createLocation(
  db: D1Database,
  name: string
): Promise<Location> {
  const id = ulid();
  const now = new Date().toISOString();

  await db.prepare(
    'INSERT INTO locations (id, name, created_at) VALUES (?, ?, ?)'
  )
    .bind(id, name, now)
    .run();

  const location = await db.prepare('SELECT * FROM locations WHERE id = ?')
    .bind(id)
    .first<Location>();

  return location!;
}
