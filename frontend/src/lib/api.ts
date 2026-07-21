import axios from 'axios';
import type { Upload, UploadStats } from '../types/upload';

const client = axios.create({ baseURL: import.meta.env.VITE_API_URL ?? '/api' });

export const api = {
  uploads: {
    list: (skip = 0, take = 20) =>
      client.get<Upload[]>('/uploads', { params: { skip, take } }).then((r) => r.data),
    one: (id: string) => client.get<Upload>(`/uploads/${id}`).then((r) => r.data),
    stats: () => client.get<UploadStats>('/uploads/stats').then((r) => r.data),
    delete: (id: string) => client.delete(`/uploads/${id}`).then((r) => r.data),
  },
  analytics: {
    insight: () => client.get('/analytics').then((r) => r.data),
    performance: () => client.get('/analytics/performance').then((r) => r.data),
    analyze: () => client.post('/analytics/analyze').then((r) => r.data),
  },
  scheduler: {
    trigger: () => client.post<{ success: boolean; uploadId?: string; error?: string }>('/scheduler/trigger').then((r) => r.data),
    retry: (id: string) => client.post<{ success: boolean; uploadId?: string; error?: string }>(`/scheduler/retry/${id}`).then((r) => r.data),
    status: () => client.get<{ isRunning: boolean }>('/scheduler/status').then((r) => r.data),
  },
};
