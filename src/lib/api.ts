import type { Item, Task, Completion, Reading, EffectiveReading, TaskStatus, Location } from './types';

const API_BASE = '/api';

async function fetchJSON<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${url}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options?.headers,
    },
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText })) as { error?: string };
    throw new Error(body.error || 'Request failed');
  }

  return res.json();
}

// Items
export async function getItems(): Promise<Item[]> {
  const data = await fetchJSON<{ items: Item[] }>('/items');
  return data.items;
}

export interface ItemWithEffectiveReadings {
  item: Item;
  effective_readings: EffectiveReading[] | null;
}

export async function getItem(id: string): Promise<Item> {
  const data = await fetchJSON<ItemWithEffectiveReadings>(`/items/${id}`);
  return data.item;
}

export async function getItemWithReadings(id: string): Promise<ItemWithEffectiveReadings> {
  return fetchJSON<ItemWithEffectiveReadings>(`/items/${id}`);
}

export async function createItem(item: {
  name: string;
  category: string;
  description?: string;
  url?: string;
  parent_id?: string;
  location_id?: string;
  is_personal?: boolean;
}): Promise<Item> {
  const data = await fetchJSON<{ item: Item }>('/items', {
    method: 'POST',
    body: JSON.stringify(item),
  });
  return data.item;
}

export async function updateItem(
  id: string,
  updates: {
    name?: string;
    description?: string;
    url?: string | null;
    location_id?: string | null;
    is_personal?: boolean;
  }
): Promise<Item> {
  const data = await fetchJSON<{ item: Item }>(`/items/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  });
  return data.item;
}

export async function getItemChildren(id: string): Promise<Item[]> {
  const data = await fetchJSON<{ items: Item[] }>(`/items/${id}/children`);
  return data.items;
}

export async function deleteItem(id: string): Promise<void> {
  await fetchJSON<{ success: boolean }>(`/items/${id}`, {
    method: 'DELETE',
  });
}

export async function uploadItemThumbnail(itemId: string, file: File): Promise<Item> {
  const formData = new FormData();
  formData.append('file', file);

  const res = await fetch(`${API_BASE}/items/${itemId}/thumbnail`, {
    method: 'POST',
    body: formData,
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText })) as { error?: string };
    throw new Error(body.error || 'Upload failed');
  }

  const data = await res.json() as { item: Item };
  return data.item;
}

export async function deleteItemThumbnail(itemId: string): Promise<Item> {
  const data = await fetchJSON<{ item: Item }>(`/items/${itemId}/thumbnail`, {
    method: 'DELETE',
  });
  return data.item;
}

export function getItemThumbnailUrl(itemId: string, size?: { w?: number; h?: number }): string {
  const params = new URLSearchParams();
  if (size?.w) params.set('w', size.w.toString());
  if (size?.h) params.set('h', size.h.toString());
  const query = params.toString();
  return `${API_BASE}/items/${itemId}/thumbnail${query ? `?${query}` : ''}`;
}

// Tasks
export interface TaskWithStatus extends Task {
  status: TaskStatus;
  last_completion: Completion | null;
  due_date: string | null;
  due_usage: number | null;
  item_name?: string;
  item_is_personal?: boolean;
  is_suppressed?: boolean;
}

export async function getAllTasks(options?: { locationId?: string }): Promise<TaskWithStatus[]> {
  const query = options?.locationId ? `?location_id=${options.locationId}` : '';
  const data = await fetchJSON<{ tasks: TaskWithStatus[] }>(`/tasks${query}`);
  return data.tasks;
}

export async function getItemTasks(itemId: string, options?: { tree?: boolean }): Promise<TaskWithStatus[]> {
  const query = options?.tree ? '?tree=true' : '';
  const data = await fetchJSON<{ tasks: TaskWithStatus[] }>(
    `/items/${itemId}/tasks${query}`
  );
  return data.tasks;
}

export async function createTask(
  itemId: string,
  task: {
    name: string;
    description?: string;
    url?: string;
    interval_type: string;
    interval_months?: number;
    interval_days?: number;
    interval_usage_value?: number;
    interval_usage_unit?: string;
    due_date?: string;
  }
): Promise<Task> {
  const data = await fetchJSON<{ task: Task }>(`/items/${itemId}/tasks`, {
    method: 'POST',
    body: JSON.stringify(task),
  });
  return data.task;
}

export async function updateTask(
  id: string,
  updates: {
    name?: string;
    description?: string;
    url?: string | null;
    due_date?: string | null;
  }
): Promise<Task> {
  const data = await fetchJSON<{ task: Task }>(`/tasks/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  });
  return data.task;
}

export async function deleteTask(id: string): Promise<void> {
  await fetchJSON<{ success: boolean }>(`/tasks/${id}`, {
    method: 'DELETE',
  });
}

export async function snoozeTask(taskId: string, days: number): Promise<Task> {
  const suppressedUntil = new Date();
  suppressedUntil.setDate(suppressedUntil.getDate() + days);
  const data = await fetchJSON<{ task: Task }>(`/tasks/${taskId}`, {
    method: 'PATCH',
    body: JSON.stringify({ suppressed_until: suppressedUntil.toISOString() }),
  });
  return data.task;
}

export async function unsnoozeTask(taskId: string): Promise<Task> {
  const data = await fetchJSON<{ task: Task }>(`/tasks/${taskId}`, {
    method: 'PATCH',
    body: JSON.stringify({ suppressed_until: null }),
  });
  return data.task;
}

// Completions
export async function getTaskCompletions(taskId: string): Promise<Completion[]> {
  const data = await fetchJSON<{ completions: Completion[] }>(
    `/tasks/${taskId}/completions`
  );
  return data.completions;
}

export async function createCompletion(
  taskId: string,
  completion: {
    completed_at?: string;
    notes?: string;
    meter_reading?: number;
    meter_type?: string;
  }
): Promise<Completion> {
  const data = await fetchJSON<{ completion: Completion }>(
    `/tasks/${taskId}/completions`,
    {
      method: 'POST',
      body: JSON.stringify(completion),
    }
  );
  return data.completion;
}

// Readings
export async function getItemReadings(itemId: string): Promise<Reading[]> {
  const data = await fetchJSON<{ readings: Reading[] }>(
    `/items/${itemId}/readings`
  );
  return data.readings;
}

// Baseline (for SMOH on aircraft child items)
export async function setBaseline(
  itemId: string,
  meterType: string,
  value?: number
): Promise<{ baseline: number; effective_readings: EffectiveReading[] }> {
  return fetchJSON<{ baseline: number; effective_readings: EffectiveReading[] }>(
    `/items/${itemId}/baseline`,
    {
      method: 'POST',
      body: JSON.stringify({ meter_type: meterType, value }),
    }
  );
}

export async function createReading(
  itemId: string,
  reading: {
    meter_type: string;
    value: number;
    recorded_at?: string;
    notes?: string;
  }
): Promise<Reading> {
  const data = await fetchJSON<{ reading: Reading }>(
    `/items/${itemId}/readings`,
    {
      method: 'POST',
      body: JSON.stringify(reading),
    }
  );
  return data.reading;
}

// Locations
export async function getLocations(): Promise<Location[]> {
  const data = await fetchJSON<{ locations: Location[] }>('/locations');
  return data.locations;
}

export async function createLocation(name: string): Promise<Location> {
  const data = await fetchJSON<{ location: Location }>('/locations', {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
  return data.location;
}
