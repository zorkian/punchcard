-- Remove unused indexes
DROP INDEX IF EXISTS idx_items_category;
DROP INDEX IF EXISTS idx_items_is_personal;
DROP INDEX IF EXISTS idx_readings_meter_type;
DROP INDEX IF EXISTS idx_readings_recorded_at;
DROP INDEX IF EXISTS idx_completions_completed_at;
