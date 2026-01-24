-- Seed data for Punchcard
-- Using INSERT OR REPLACE to allow re-running

-- Sample user
INSERT OR REPLACE INTO users (id, email, name, created_at) VALUES
    ('01HX0000000000000000000001', 'demo@example.com', 'Demo User', '2024-01-01T00:00:00Z');

-- Sample aircraft
INSERT OR REPLACE INTO items (id, parent_id, name, category, description, created_by, created_at, updated_at) VALUES
    ('01HX0000000000000000000010', NULL, 'N12345', 'aircraft', '1975 Cessna 172M', 'demo@example.com', '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z'),
    ('01HX0000000000000000000011', '01HX0000000000000000000010', 'O-320-E2D Engine', 'engine', 'Lycoming 150hp', 'demo@example.com', '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z');

-- Aircraft metadata
INSERT OR REPLACE INTO item_metadata (item_id, key, value) VALUES
    ('01HX0000000000000000000010', 'serial_number', '17265432'),
    ('01HX0000000000000000000010', 'year', '1975'),
    ('01HX0000000000000000000011', 'serial_number', 'L-12345-51A'),
    ('01HX0000000000000000000011', 'tbo_hours', '2000');

-- Sample vehicle
INSERT OR REPLACE INTO items (id, parent_id, name, category, description, created_by, created_at, updated_at) VALUES
    ('01HX0000000000000000000020', NULL, '2020 Toyota Tacoma', 'vehicle', 'Daily driver truck', 'demo@example.com', '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z');

-- Vehicle metadata
INSERT OR REPLACE INTO item_metadata (item_id, key, value) VALUES
    ('01HX0000000000000000000020', 'vin', '5TFCZ5AN0LX123456'),
    ('01HX0000000000000000000020', 'license_plate', 'ABC-1234'),
    ('01HX0000000000000000000020', 'year', '2020');

-- Initial readings
INSERT OR REPLACE INTO readings (id, item_id, meter_type, value, recorded_at, recorded_by, notes) VALUES
    ('01HX0000000000000000000100', '01HX0000000000000000000010', 'hours', 3250.5, '2024-01-01T00:00:00Z', 'demo@example.com', 'Initial tach time'),
    ('01HX0000000000000000000101', '01HX0000000000000000000011', 'hours', 1250.0, '2024-01-01T00:00:00Z', 'demo@example.com', 'Engine SMOH time'),
    ('01HX0000000000000000000102', '01HX0000000000000000000020', 'miles', 45000, '2024-01-01T00:00:00Z', 'demo@example.com', 'Current odometer');

-- Aircraft tasks
INSERT OR REPLACE INTO tasks (id, item_id, name, description, interval_type, interval_months, interval_days, interval_usage_value, interval_usage_unit, created_by, created_at, updated_at) VALUES
    ('01HX0000000000000000000200', '01HX0000000000000000000010', 'Annual Inspection', 'FAA required annual inspection', 'calendar', 12, NULL, NULL, NULL, 'demo@example.com', '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z'),
    ('01HX0000000000000000000201', '01HX0000000000000000000010', 'Transponder Check', 'FAA required 24-month transponder/encoder test', 'calendar', 24, NULL, NULL, NULL, 'demo@example.com', '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z'),
    ('01HX0000000000000000000202', '01HX0000000000000000000010', 'ELT Battery', 'Replace ELT battery', 'calendar', 12, NULL, NULL, NULL, 'demo@example.com', '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z');

-- Engine tasks
INSERT OR REPLACE INTO tasks (id, item_id, name, description, interval_type, interval_months, interval_days, interval_usage_value, interval_usage_unit, created_by, created_at, updated_at) VALUES
    ('01HX0000000000000000000210', '01HX0000000000000000000011', 'Oil Change', 'Change oil and filter', 'calendar_or_usage', 4, NULL, 50, 'hours', 'demo@example.com', '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z'),
    ('01HX0000000000000000000211', '01HX0000000000000000000011', 'Spark Plugs', 'Clean and rotate spark plugs', 'usage', NULL, NULL, 100, 'hours', 'demo@example.com', '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z'),
    ('01HX0000000000000000000212', '01HX0000000000000000000011', 'Engine Overhaul', 'Major overhaul at TBO', 'usage', NULL, NULL, 2000, 'hours', 'demo@example.com', '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z');

-- Vehicle tasks
INSERT OR REPLACE INTO tasks (id, item_id, name, description, interval_type, interval_months, interval_days, interval_usage_value, interval_usage_unit, created_by, created_at, updated_at) VALUES
    ('01HX0000000000000000000220', '01HX0000000000000000000020', 'Oil Change', 'Change oil and filter', 'calendar_or_usage', 6, NULL, 5000, 'miles', 'demo@example.com', '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z'),
    ('01HX0000000000000000000221', '01HX0000000000000000000020', 'Tire Rotation', 'Rotate tires', 'usage', NULL, NULL, 7500, 'miles', 'demo@example.com', '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z'),
    ('01HX0000000000000000000222', '01HX0000000000000000000020', 'Air Filter', 'Replace engine air filter', 'usage', NULL, NULL, 30000, 'miles', 'demo@example.com', '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z');

-- Sample completions (annual was done recently)
INSERT OR REPLACE INTO completions (id, task_id, completed_at, notes, meter_reading, meter_type, completed_by, created_at) VALUES
    ('01HX0000000000000000000300', '01HX0000000000000000000200', '2024-03-15T00:00:00Z', 'Annual completed by Joe''s Aircraft Maintenance. All ADs complied with.', 3245.0, 'hours', 'demo@example.com', '2024-03-15T00:00:00Z'),
    ('01HX0000000000000000000301', '01HX0000000000000000000210', '2024-02-01T00:00:00Z', 'Changed to Aeroshell 15W-50. Filter: Champion CH48110-1', 3200.0, 'hours', 'demo@example.com', '2024-02-01T00:00:00Z'),
    ('01HX0000000000000000000302', '01HX0000000000000000000220', '2024-01-15T00:00:00Z', 'Mobil 1 synthetic 0W-20, Toyota OEM filter', 43500, 'miles', 'demo@example.com', '2024-01-15T00:00:00Z');
