-- Add suppressed_until column to tasks table for snooze functionality
ALTER TABLE tasks ADD COLUMN suppressed_until TEXT;
