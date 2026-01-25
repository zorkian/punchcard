/**
 * Shared authorization helpers for API routes.
 */

/**
 * Check if a user can access an item.
 * Walks up the parent chain to check if any ancestor is personal and not owned by the user.
 */
export async function canAccessItem(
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
 * Get the item_id for a task.
 */
export async function getTaskItemId(
  db: D1Database,
  taskId: string
): Promise<string | null> {
  const task = await db
    .prepare('SELECT item_id FROM tasks WHERE id = ?')
    .bind(taskId)
    .first<{ item_id: string }>();
  return task?.item_id ?? null;
}

/**
 * Get the task_id for a completion.
 */
export async function getCompletionTaskId(
  db: D1Database,
  completionId: string
): Promise<string | null> {
  const completion = await db
    .prepare('SELECT task_id FROM completions WHERE id = ?')
    .bind(completionId)
    .first<{ task_id: string }>();
  return completion?.task_id ?? null;
}
