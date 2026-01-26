-- Add 'expiration' to the interval_type CHECK constraint
-- SQLite requires recreating the table to modify CHECK constraints

-- Disable foreign keys to prevent CASCADE deletes during table swap
PRAGMA foreign_keys = OFF;

-- Create new table with updated constraint
CREATE TABLE tasks_new (
    id TEXT PRIMARY KEY,
    item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    url TEXT,
    interval_type TEXT NOT NULL CHECK (interval_type IN ('once', 'calendar', 'days', 'usage', 'calendar_or_usage', 'days_or_usage', 'expiration')),
    interval_months INTEGER,
    interval_days INTEGER,
    interval_usage_value REAL,
    interval_usage_unit TEXT,
    due_date TEXT,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Copy data from old table
INSERT INTO tasks_new SELECT
    id, item_id, name, description, url, interval_type,
    interval_months, interval_days, interval_usage_value, interval_usage_unit,
    due_date, created_by, created_at, updated_at
FROM tasks;

-- Drop old table
DROP TABLE tasks;

-- Rename new table
ALTER TABLE tasks_new RENAME TO tasks;

-- Recreate indexes
CREATE INDEX IF NOT EXISTS idx_tasks_item_id ON tasks(item_id);
CREATE INDEX IF NOT EXISTS idx_tasks_due_date ON tasks(due_date);

-- Re-enable foreign keys
PRAGMA foreign_keys = ON;
