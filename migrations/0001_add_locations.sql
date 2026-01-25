-- Add locations support
-- Locations allow filtering items and tasks by physical location

-- Create locations table
CREATE TABLE IF NOT EXISTS locations (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Add location_id to items (only top-level items use this; children inherit)
ALTER TABLE items ADD COLUMN location_id TEXT REFERENCES locations(id) ON DELETE SET NULL;

-- Index for filtering items by location
CREATE INDEX IF NOT EXISTS idx_items_location_id ON items(location_id);
