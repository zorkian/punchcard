-- Add due_date column to tasks for one-time tasks with specific deadlines
ALTER TABLE tasks ADD COLUMN due_date TEXT;

-- Index for querying tasks by due date
CREATE INDEX IF NOT EXISTS idx_tasks_due_date ON tasks(due_date);
