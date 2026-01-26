-- Add suppressed_until column to tasks table for snooze functionality
ALTER TABLE tasks ADD COLUMN suppressed_until TEXT;
CREATE INDEX idx_tasks_suppressed_until ON tasks(suppressed_until);
