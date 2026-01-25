-- Add personal/private items support
-- Personal items are only visible to the user who created them

-- Add is_personal flag to items (only meaningful on top-level items; children inherit)
ALTER TABLE items ADD COLUMN is_personal INTEGER NOT NULL DEFAULT 0;

-- Index for filtering personal items
CREATE INDEX IF NOT EXISTS idx_items_is_personal ON items(is_personal);
