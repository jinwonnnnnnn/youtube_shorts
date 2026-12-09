import axios from 'axios';
import type { Upload, UploadStats } from '../types/upload';
import type { StoryCandidate } from '../types/candidate';

export type WorldCandidate = {
  id: string; videoUrl: string; title: string; channelTitle: string; channelUrl: string; thumbnailUrl: string | null;
  views: number; status: 'PENDING' | 'MAKING' | 'USED' | 'FAILED' | 'REJECTED'; uploadUrl: string | null; error: string | null; createdAt: string;
  draftTitle: string | null; draftScript: string | null; permitted: boolean; permittedAt: string | null; keyword: string | null; source: string | null; riskNote: string | null;
};

export type GoalChannel = {
  channel: 'main' | 'world'; name: string; subscribers: number; views: number; videos: number; subsProgress: number;
  subs7d: number; views7d: number; hits: number; liveVideos: number; recentMedian: number;
  best: { title: string; views: number } | null; growth: { day: string; views: number; subs: number }[];
};
export type Goals = { goalSubs: number; goalViews: number; channels: GoalChannel[]; at: string };

export type WorldCreator = {
  id: string; handle: string; displayName: string | null; profileUrl: string; foundVia: string | null;
  blanketPermission: boolean; active: boolean; youtubeRisk: string | null; lastCheckedAt: string | null; createdAt: string;
};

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
    goals: () => client.get<Goals>('/analytics/goals', { timeout: 60_000 }).then((r) => r.data),
    analyze: (channel = 'main') => client.post('/analytics/analyze', null, { params: { channel } }).then((r) => r.data),
  },
  world: {
    run: () => client.post<{ success: boolean; uploadId?: string; url?: string; error?: string }>('/world/run').then((r) => r.data),
    candidates: () => client.get<WorldCandidate[]>('/world/candidates').then((r) => r.data),
    discover: () => client.post<{ added: number; creators: number }>('/world/candidates/discover', null, { timeout: 8 * 60_000 }).then((r) => r.data),
    update: (id: string, body: { permitted?: boolean; draftTitle?: string; draftScript?: string }) =>
      client.patch(`/world/candidates/${id}`, body).then((r) => r.data),
    // 영상 받기·더빙·합성·업로드까지 수 분
    upload: (id: string) =>
      client.post<{ success: boolean; url?: string; error?: string }>(`/world/candidates/${id}/upload`, null, { timeout: 10 * 60_000 }).then((r) => r.data),
    reject: (id: string) => client.post(`/world/candidates/${id}/reject`).then((r) => r.data),
    reorder: (ids: string[]) => client.post('/world/queue', { ids }).then((r) => r.data),
    creators: () => client.get<WorldCreator[]>('/world/creators').then((r) => r.data),
    addCreator: (input: string) => client.post<{ ok: boolean; error?: string }>('/world/creators', { input }).then((r) => r.data),
    updateCreator: (id: string, body: { blanketPermission?: boolean; active?: boolean }) => client.patch(`/world/creators/${id}`, body).then((r) => r.data),
    // 영상 정보 확인·유튜브 중복 검색·초안 작성까지 수십 초
    add: (url: string, note?: string) =>
      client.post<{ ok: boolean; error?: string; id?: string; riskNote?: string | null }>('/world/candidates/add', { url, note }, { timeout: 3 * 60_000 }).then((r) => r.data),
  },
  scheduler: {
    trigger: () => client.post<{ success: boolean; uploadId?: string; error?: string }>('/scheduler/trigger').then((r) => r.data),
    retry: (id: string) => client.post<{ success: boolean; uploadId?: string; error?: string }>(`/scheduler/retry/${id}`).then((r) => r.data),
    status: () => client.get<{ isRunning: boolean }>('/scheduler/status').then((r) => r.data),
  },
};
