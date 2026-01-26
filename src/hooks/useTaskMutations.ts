import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  createTask,
  updateTask,
  deleteTask,
  createCompletion,
  snoozeTask,
  unsnoozeTask,
} from '../lib/api';

export function useTaskMutations(taskId: string) {
  const queryClient = useQueryClient();

  const invalidateTaskQueries = () => {
    queryClient.invalidateQueries({ queryKey: ['item-tasks'] });
    queryClient.invalidateQueries({ queryKey: ['tasks'] });
  };

  const update = useMutation({
    mutationFn: (data: Parameters<typeof updateTask>[1]) => updateTask(taskId, data),
    onSuccess: () => {
      invalidateTaskQueries();
    },
    onError: (err) => {
      alert(err instanceof Error ? err.message : 'Failed to update task');
    },
  });

  const remove = useMutation({
    mutationFn: () => deleteTask(taskId),
    onSuccess: () => {
      invalidateTaskQueries();
    },
    onError: (err) => {
      alert(err instanceof Error ? err.message : 'Failed to delete task');
    },
  });

  const complete = useMutation({
    mutationFn: (data: Parameters<typeof createCompletion>[1]) => createCompletion(taskId, data),
    onSuccess: () => {
      invalidateTaskQueries();
      queryClient.invalidateQueries({ queryKey: ['item-readings'] });
      queryClient.invalidateQueries({ queryKey: ['item'] });
    },
    onError: (err) => {
      alert(err instanceof Error ? err.message : 'Failed to log completion');
    },
  });

  const snooze = useMutation({
    mutationFn: (days: number) => snoozeTask(taskId, days),
    onSuccess: () => {
      invalidateTaskQueries();
    },
    onError: (err) => {
      alert(err instanceof Error ? err.message : 'Failed to snooze task');
    },
  });

  const unsnooze = useMutation({
    mutationFn: () => unsnoozeTask(taskId),
    onSuccess: () => {
      invalidateTaskQueries();
    },
    onError: (err) => {
      alert(err instanceof Error ? err.message : 'Failed to unsnooze task');
    },
  });

  return {
    update,
    remove,
    complete,
    snooze,
    unsnooze,
    isUpdating: update.isPending,
    isDeleting: remove.isPending,
    isCompleting: complete.isPending,
    isSnoozing: snooze.isPending || unsnooze.isPending,
  };
}

export function useCreateTask(itemId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: Parameters<typeof createTask>[1]) => createTask(itemId, data),
    onSuccess: () => {
      // Invalidate all item-tasks queries, not just this item, because
      // parent items fetch child tasks with tree:true
      queryClient.invalidateQueries({ queryKey: ['item-tasks'] });
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
    },
    onError: (err) => {
      alert(err instanceof Error ? err.message : 'Failed to add task');
    },
  });
}
