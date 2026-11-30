import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useChannelStore } from '../stores/channelStore';

export function useUploadList(skip = 0, take = 20) {
  const channel = useChannelStore((s) => s.channel);
  return useQuery({
    queryKey: ['uploads', channel, skip, take],
    queryFn: () => api.uploads.list(skip, take, channel),
    refetchInterval: 60_000,
  });
}

export function useUploadStats() {
  const channel = useChannelStore((s) => s.channel);
  return useQuery({
    queryKey: ['uploads', channel, 'stats'],
    queryFn: () => api.uploads.stats(channel),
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
  const channel = useChannelStore((s) => s.channel);
  return useMutation({
    mutationFn: () => (channel === 'world' ? api.world.run() : api.scheduler.trigger()),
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
