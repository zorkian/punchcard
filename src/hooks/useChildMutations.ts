import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createItem } from '../lib/api';
import type { ItemCategory } from '../lib/types';

export function useCreateChild(parentId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: { name: string; category: ItemCategory; description?: string }) =>
      createItem({
        ...data,
        parent_id: parentId,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['item-children', parentId] });
    },
    onError: (err) => {
      alert(err instanceof Error ? err.message : 'Failed to add component');
    },
  });
}
