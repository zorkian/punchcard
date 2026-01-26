/**
 * Input validation helpers for API routes.
 */

import type { ItemCategory, IntervalType } from '../lib/types';

const VALID_CATEGORIES: ItemCategory[] = [
  'aircraft',
  'engine',
  'prop',
  'vehicle',
  'property',
  'equipment',
  'other',
];

const VALID_INTERVAL_TYPES: IntervalType[] = [
  'once',
  'calendar',
  'days',
  'usage',
  'calendar_or_usage',
  'days_or_usage',
  'expiration',
];

export function isValidCategory(category: string): category is ItemCategory {
  return VALID_CATEGORIES.includes(category as ItemCategory);
}

export function isValidIntervalType(
  intervalType: string
): intervalType is IntervalType {
  return VALID_INTERVAL_TYPES.includes(intervalType as IntervalType);
}

// Text length limits
const MAX_NAME_LENGTH = 255;
const MAX_DESCRIPTION_LENGTH = 10000;
const MAX_NOTES_LENGTH = 10000;
const MAX_METER_TYPE_LENGTH = 100;

export interface ValidationError {
  field: string;
  message: string;
}

export function validateName(name: string): ValidationError | null {
  if (name.length > MAX_NAME_LENGTH) {
    return { field: 'name', message: `Name cannot exceed ${MAX_NAME_LENGTH} characters` };
  }
  return null;
}

export function validateDescription(description: string | undefined | null): ValidationError | null {
  if (description && description.length > MAX_DESCRIPTION_LENGTH) {
    return { field: 'description', message: `Description cannot exceed ${MAX_DESCRIPTION_LENGTH} characters` };
  }
  return null;
}

export function validateNotes(notes: string | undefined | null): ValidationError | null {
  if (notes && notes.length > MAX_NOTES_LENGTH) {
    return { field: 'notes', message: `Notes cannot exceed ${MAX_NOTES_LENGTH} characters` };
  }
  return null;
}

export function validateMeterType(meterType: string | undefined | null): ValidationError | null {
  if (meterType && meterType.length > MAX_METER_TYPE_LENGTH) {
    return { field: 'meter_type', message: `Meter type cannot exceed ${MAX_METER_TYPE_LENGTH} characters` };
  }
  return null;
}
