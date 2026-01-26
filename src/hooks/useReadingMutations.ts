import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createReading, setBaseline } from '../lib/api';

export function useReadingMutations(itemId: string) {
  const queryClient = useQueryClient();

  const invalidateReadingQueries = () => {
    queryClient.invalidateQueries({ queryKey: ['item-readings', itemId] });
    queryClient.invalidateQueries({ queryKey: ['item-tasks', itemId] });
    queryClient.invalidateQueries({ queryKey: ['item', itemId] });
  };

  const create = useMutation({
    mutationFn: (data: { meter_type: string; value: number }) => createReading(itemId, data),
    onSuccess: () => {
      invalidateReadingQueries();
    },
    onError: (err) => {
      alert(err instanceof Error ? err.message : 'Failed to save reading');
    },
  });

  const updateBaseline = useMutation({
    mutationFn: (data: { meterType: string; value?: number }) =>
      setBaseline(itemId, data.meterType, data.value),
    onSuccess: () => {
      invalidateReadingQueries();
    },
    onError: (err) => {
      alert(err instanceof Error ? err.message : 'Failed to update baseline');
    },
  });

  return {
    create,
    updateBaseline,
    isCreating: create.isPending,
    isUpdatingBaseline: updateBaseline.isPending,
  };
}
