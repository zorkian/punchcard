-- Punchcard Database Schema
-- All IDs are ULIDs (sortable, URL-safe)
-- All timestamps are UTC ISO 8601 strings

-- Users table (auto-created on first action)
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    name TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Locations - places where items are kept/maintained
CREATE TABLE IF NOT EXISTS locations (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Items - things to maintain (vehicles, property, equipment)
CREATE TABLE IF NOT EXISTS items (
    id TEXT PRIMARY KEY,
    parent_id TEXT REFERENCES items(id) ON DELETE CASCADE,
    location_id TEXT REFERENCES locations(id) ON DELETE SET NULL,
    is_personal INTEGER NOT NULL DEFAULT 0,
    name TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('aircraft', 'engine', 'prop', 'vehicle', 'property', 'equipment', 'other')),
    description TEXT,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_items_parent_id ON items(parent_id);
CREATE INDEX IF NOT EXISTS idx_items_category ON items(category);
CREATE INDEX IF NOT EXISTS idx_items_location_id ON items(location_id);
CREATE INDEX IF NOT EXISTS idx_items_is_personal ON items(is_personal);

-- Item metadata - flexible key/value attributes
CREATE TABLE IF NOT EXISTS item_metadata (
    item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    key TEXT NOT NULL,
    value TEXT,
    PRIMARY KEY (item_id, key)
);

-- Readings - meter/interval readings for items
CREATE TABLE IF NOT EXISTS readings (
    id TEXT PRIMARY KEY,
    item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    meter_type TEXT NOT NULL,
    value REAL NOT NULL,
    recorded_at TEXT NOT NULL DEFAULT (datetime('now')),
    recorded_by TEXT NOT NULL,
    notes TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_readings_item_id ON readings(item_id);
CREATE INDEX IF NOT EXISTS idx_readings_meter_type ON readings(meter_type);
CREATE INDEX IF NOT EXISTS idx_readings_recorded_at ON readings(recorded_at);

-- Tasks - recurring maintenance tasks
CREATE TABLE IF NOT EXISTS tasks (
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

CREATE INDEX IF NOT EXISTS idx_tasks_item_id ON tasks(item_id);
CREATE INDEX IF NOT EXISTS idx_tasks_due_date ON tasks(due_date);

-- Task metadata - flexible key/value attributes
CREATE TABLE IF NOT EXISTS task_metadata (
    task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    key TEXT NOT NULL,
    value TEXT,
    PRIMARY KEY (task_id, key)
);

-- Completions - individual task completion logs
CREATE TABLE IF NOT EXISTS completions (
    id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    completed_at TEXT NOT NULL,
    notes TEXT,
    meter_reading REAL,
    meter_type TEXT,
    completed_by TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_completions_task_id ON completions(task_id);
CREATE INDEX IF NOT EXISTS idx_completions_completed_at ON completions(completed_at);

-- Completion files - files attached to completions
CREATE TABLE IF NOT EXISTS completion_files (
    id TEXT PRIMARY KEY,
    completion_id TEXT NOT NULL REFERENCES completions(id) ON DELETE CASCADE,
    filename TEXT NOT NULL,
    content_type TEXT NOT NULL,
    r2_key TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    uploaded_by TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_completion_files_completion_id ON completion_files(completion_id);
