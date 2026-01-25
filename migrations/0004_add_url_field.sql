-- Add URL field to items and tasks for linking to external resources
ALTER TABLE items ADD COLUMN url TEXT;
ALTER TABLE tasks ADD COLUMN url TEXT;
