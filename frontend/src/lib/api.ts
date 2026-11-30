import axios from 'axios';
import type { Upload, UploadStats } from '../types/upload';
import type { StoryCandidate } from '../types/candidate';

const client = axios.create({ baseURL: import.meta.env.VITE_API_URL ?? '/api' });

export const api = {
  candidates: {
    list: (status?: string) =>
      client.get<StoryCandidate[]>('/candidates', { params: status ? { status } : {} }).then((r) => r.data),
    generate: (topN = 7) => client.post<StoryCandidate[]>('/candidates/generate', { topN }).then((r) => r.data),
    approve: (id: string) => client.patch(`/candidates/${id}/approve`).then((r) => r.data),
    reject: (id: string) => client.patch(`/candidates/${id}/reject`).then((r) => r.data),
    delete: (id: string) => client.delete(`/candidates/${id}`).then((r) => r.data),
    clear: () => client.delete('/candidates').then((r) => r.data),
  },
  uploads: {
    list: (skip = 0, take = 20, channel = 'main') =>
      client.get<Upload[]>('/uploads', { params: { skip, take, channel } }).then((r) => r.data),
    one: (id: string) => client.get<Upload>(`/uploads/${id}`).then((r) => r.data),
    stats: (channel = 'main') => client.get<UploadStats>('/uploads/stats', { params: { channel } }).then((r) => r.data),
    delete: (id: string) => client.delete(`/uploads/${id}`).then((r) => r.data),
  },
  analytics: {
    insight: (channel = 'main') => client.get('/analytics', { params: { channel } }).then((r) => r.data),
    performance: (channel = 'main') => client.get('/analytics/performance', { params: { channel } }).then((r) => r.data),
    analyze: (channel = 'main') => client.post('/analytics/analyze', null, { params: { channel } }).then((r) => r.data),
  },
  world: {
    run: () => client.post<{ success: boolean; uploadId?: string; url?: string; error?: string }>('/world/run').then((r) => r.data),
    // 영상 받기·대본·합성·업로드까지 수 분 → 타임아웃 넉넉히
    fromUrl: (body: { url: string; credit: string; note?: string; permission: boolean }) =>
      client.post<{ success: boolean; uploadId?: string; url?: string; error?: string }>('/world/from-url', body, { timeout: 10 * 60_000 }).then((r) => r.data),
  },
  scheduler: {
    trigger: () => client.post<{ success: boolean; uploadId?: string; error?: string }>('/scheduler/trigger').then((r) => r.data),
    retry: (id: string) => client.post<{ success: boolean; uploadId?: string; error?: string }>(`/scheduler/retry/${id}`).then((r) => r.data),
    status: () => client.get<{ isRunning: boolean }>('/scheduler/status').then((r) => r.data),
  },
};
