// Core entity types matching the database schema

export interface User {
  id: string;
  email: string;
  name: string | null;
  created_at: string;
}

export interface Location {
  id: string;
  name: string;
  created_at: string;
}

export interface Item {
  id: string;
  parent_id: string | null;
  location_id: string | null;
  is_personal: boolean;
  name: string;
  category: ItemCategory;
  description: string | null;
  url: string | null;
  thumbnail_r2_key: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export type ItemCategory =
  | 'aircraft'
  | 'engine'
  | 'prop'
  | 'vehicle'
  | 'property'
  | 'equipment'
  | 'other';

export interface ItemMetadata {
  item_id: string;
  key: string;
  value: string | null;
}

export interface Reading {
  id: string;
  item_id: string;
  meter_type: string;
  value: number;
  recorded_at: string;
  recorded_by: string;
  notes: string | null;
  created_at: string;
}

// Effective reading for child items (inherits from parent)
export interface EffectiveReading {
  meter_type: string;
  parent_value: number;
  baseline: number | null;  // Only set for aircraft children
  smoh: number | null;      // Only set for aircraft children (parent_value - baseline)
  recorded_at: string;
}

export interface Task {
  id: string;
  item_id: string;
  name: string;
  description: string | null;
  url: string | null;
  interval_type: IntervalType;
  interval_months: number | null;
  interval_days: number | null;
  interval_usage_value: number | null;
  interval_usage_unit: string | null;
  due_date: string | null;
  suppressed_until: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export type IntervalType =
  | 'once'
  | 'calendar'
  | 'days'
  | 'usage'
  | 'calendar_or_usage'
  | 'days_or_usage'
  | 'expiration';

export interface TaskMetadata {
  task_id: string;
  key: string;
  value: string | null;
}

export interface Completion {
  id: string;
  task_id: string;
  completed_at: string;
  notes: string | null;
  meter_reading: number | null;
  meter_type: string | null;
  completed_by: string;
  created_at: string;
}

export interface CompletionFile {
  id: string;
  completion_id: string;
  filename: string;
  content_type: string;
  r2_key: string;
  size_bytes: number;
  uploaded_by: string;
  created_at: string;
}

// Task status for display
export type TaskStatus = 'overdue' | 'due_soon' | 'ok' | 'never_completed';

export interface TaskWithStatus extends Task {
  status: TaskStatus;
  last_completion: Completion | null;
  due_date: string | null;
  due_usage: number | null;
}
