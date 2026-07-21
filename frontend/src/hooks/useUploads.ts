import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';

export function useUploadList(skip = 0, take = 20) {
  return useQuery({
    queryKey: ['uploads', skip, take],
    queryFn: () => api.uploads.list(skip, take),
    refetchInterval: 60_000,
  });
}

export function useUploadStats() {
  return useQuery({
    queryKey: ['uploads', 'stats'],
    queryFn: api.uploads.stats,
    refetchInterval: 60_000,
  });
}

export function useSchedulerStatus() {
  return useQuery({
    queryKey: ['scheduler', 'status'],
    queryFn: api.scheduler.status,
    refetchInterval: 30_000,
  });
}

export function useTriggerPipeline() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: api.scheduler.trigger,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['uploads'] });
    },
  });
}

export function useDeleteUpload() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.uploads.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['uploads'] });
    },
  });
}

export function useRetryUpload() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.scheduler.retry(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['uploads'] });
    },
  });
}
