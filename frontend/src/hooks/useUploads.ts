import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';

export function useUploadList(skip = 0, take = 20) {
  return useQuery({
    queryKey: ['uploads', skip, take],
    queryFn: () => api.uploads.list(skip, take),
    refetchInterval: 10_000, // 10초마다 자동 갱신
  });
}

export function useUploadStats() {
  return useQuery({
    queryKey: ['uploads', 'stats'],
    queryFn: api.uploads.stats,
    refetchInterval: 15_000,
  });
}

export function useSchedulerStatus() {
  return useQuery({
    queryKey: ['scheduler', 'status'],
    queryFn: api.scheduler.status,
    refetchInterval: 5_000,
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
