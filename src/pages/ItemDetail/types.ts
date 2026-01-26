// Single source of truth for which form is open across all ItemDetail sections
export type OpenForm =
  | null
  | { type: 'item-edit' }
  | { type: 'reading-new' }
  | { type: 'reading-edit'; meterType: string }
  | { type: 'child-add' }
  | { type: 'task-add' }
  | { type: 'task-edit'; taskId: string }
  | { type: 'task-complete'; taskId: string }
  | { type: 'task-set-last-done'; taskId: string };
