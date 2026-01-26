import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  updateItem,
  deleteItem,
  uploadItemThumbnail,
  deleteItemThumbnail,
  createLocation,
} from '../lib/api';

export function useItemMutations(itemId: string, options?: {
  onDeleteSuccess?: () => void;
}) {
  const queryClient = useQueryClient();

  const update = useMutation({
    mutationFn: (data: Parameters<typeof updateItem>[1]) => updateItem(itemId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['item', itemId] });
      queryClient.invalidateQueries({ queryKey: ['items'] });
    },
    onError: (err) => {
      alert(err instanceof Error ? err.message : 'Failed to update item');
    },
  });

  const remove = useMutation({
    mutationFn: () => deleteItem(itemId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['items'] });
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      options?.onDeleteSuccess?.();
    },
    onError: (err) => {
      alert(err instanceof Error ? err.message : 'Failed to delete item');
    },
  });

  const uploadThumbnail = useMutation({
    mutationFn: (file: File) => uploadItemThumbnail(itemId, file),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['item', itemId] });
      queryClient.invalidateQueries({ queryKey: ['items'] });
    },
    onError: (err) => {
      alert(err instanceof Error ? err.message : 'Failed to upload thumbnail');
    },
  });

  const deleteThumbnail = useMutation({
    mutationFn: () => deleteItemThumbnail(itemId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['item', itemId] });
      queryClient.invalidateQueries({ queryKey: ['items'] });
    },
    onError: (err) => {
      alert(err instanceof Error ? err.message : 'Failed to remove thumbnail');
    },
  });

  return {
    update,
    remove,
    uploadThumbnail,
    deleteThumbnail,
    isUpdating: update.isPending,
    isDeleting: remove.isPending,
    isUploadingThumbnail: uploadThumbnail.isPending || deleteThumbnail.isPending,
  };
}

export function useLocationMutations() {
  const queryClient = useQueryClient();

  const create = useMutation({
    mutationFn: (name: string) => createLocation(name),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['locations'] });
    },
    onError: (err) => {
      alert(err instanceof Error ? err.message : 'Failed to create location');
    },
  });

  return { create };
}
