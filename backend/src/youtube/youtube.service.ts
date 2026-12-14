import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { google, youtube_v3 } from 'googleapis';
import * as fs from 'fs';
import * as path from 'path';
import { CHANNELS, CHANNEL_IDS, WORLD_CATEGORY, type ChannelId } from '../channels';

export interface UploadOptions {
  videoPath: string;
  title: string;
  description: string;
  tags: string[];
  category: string;
}

export interface UploadResult {
  videoId: string;
  videoUrl: string;
}

// YouTube 카테고리 ID 매핑
const CATEGORY_ID_MAP: Record<string, string> = {
  '유익한영상':       '27', // Education
  '이거누구잘못임?':  '22', // People & Blogs
  'Funny Stories':    '22', // People & Blogs
  [WORLD_CATEGORY]:   '27', // Education
};

@Injectable()
export class YoutubeService {
  private readonly logger = new Logger(YoutubeService.name);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private readonly oauth2Client: any;
  private readonly youtube: youtube_v3.Youtube; // main 채널
  // 채널별 클라이언트 (토큰 없는 채널은 제외 → 호출 시 에러)
  private readonly clients = new Map<ChannelId, { auth: any; yt: youtube_v3.Youtube }>();

  constructor(private readonly config: ConfigService) {
    this.oauth2Client = new google.auth.OAuth2(
      config.getOrThrow('YOUTUBE_CLIENT_ID'),
      config.getOrThrow('YOUTUBE_CLIENT_SECRET'),
      config.getOrThrow('YOUTUBE_REDIRECT_URI'),
    );

    const refreshToken = config.get('YOUTUBE_REFRESH_TOKEN');
    if (refreshToken) {
      this.oauth2Client.setCredentials({ refresh_token: refreshToken });
    }

    this.youtube = google.youtube({ version: 'v3', auth: this.oauth2Client });
    this.clients.set('main', { auth: this.oauth2Client, yt: this.youtube });

    for (const ch of CHANNEL_IDS.filter((c) => c !== 'main')) {
      const token = config.get<string>(CHANNELS[ch].tokenEnv);
      if (!token) continue;
      const auth = new google.auth.OAuth2(config.getOrThrow('YOUTUBE_CLIENT_ID'), config.getOrThrow('YOUTUBE_CLIENT_SECRET'), config.getOrThrow('YOUTUBE_REDIRECT_URI'));
      auth.setCredentials({ refresh_token: token });
      this.clients.set(ch, { auth, yt: google.youtube({ version: 'v3', auth }) });
    }
  }

  hasChannel(ch: ChannelId): boolean {
    return this.clients.has(ch);
  }

  private client(ch: ChannelId) {
    const c = this.clients.get(ch);
    if (!c) throw new Error(`채널 ${ch} 토큰 없음 (${CHANNELS[ch].tokenEnv})`);
    return c;
  }

  async upload(options: UploadOptions, channel: ChannelId = 'main'): Promise<UploadResult> {
    const { videoPath, title, description, tags, category } = options;

    const safeTitle = title.includes('#Shorts') ? title : `${title} #Shorts`;
    const categoryId = CATEGORY_ID_MAP[category] ?? '22';

    this.logger.log(`YouTube 업로드 시작: ${safeTitle}`);

    const response = await this.client(channel).yt.videos.insert({
      part: ['snippet', 'status'],
      requestBody: {
        snippet: {
          title: safeTitle.substring(0, 100),
          description,
          tags: [...tags, 'Shorts', '쇼츠', '유튜브쇼츠'],
          categoryId,
          defaultLanguage: 'ko',
          defaultAudioLanguage: 'ko',
        },
        status: {
          privacyStatus: 'public',
          selfDeclaredMadeForKids: false,
          madeForKids: false,
        },
      },
      media: {
        mimeType: 'video/mp4',
        body: fs.createReadStream(videoPath),
      },
    });

    const videoId = response.data.id!;
    const videoUrl = `https://www.youtube.com/shorts/${videoId}`;

    this.logger.log(`업로드 완료: ${videoUrl}`);
    return { videoId, videoUrl };
  }

  async getChannelVideoTitles(maxResults = 50, channel: ChannelId = 'main'): Promise<string[]> {
    try {
      const yt = this.client(channel).yt;
      const channelRes = await yt.channels.list({
        part: ['contentDetails'],
        mine: true,
      });
      const uploadsPlaylistId = channelRes.data.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
      if (!uploadsPlaylistId) return [];

      const res = await yt.playlistItems.list({
        part: ['snippet'],
        playlistId: uploadsPlaylistId,
        maxResults,
      });
      return (res.data.items ?? [])
        .map((item) => item.snippet?.title ?? '')
        .filter(Boolean);
    } catch (err) {
      this.logger.warn(`채널 영상 목록 조회 실패: ${err instanceof Error ? err.message : String(err)}`);
      return [];
    }
  }

  async getTrending(): Promise<string[]> {
    try {
      const res = await this.youtube.videos.list({
        part: ['snippet'],
        chart: 'mostPopular',
        regionCode: 'KR',
        maxResults: 10,
      });
      return (res.data.items ?? []).map((v) => v.snippet?.title ?? '').filter(Boolean);
    } catch (err) {
      this.logger.warn(`트렌딩 조회 실패: ${err instanceof Error ? err.message : String(err)}`);
      return [];
    }
  }

  async searchTopShorts(query: string, maxResults = 10): Promise<{ id: string; title: string; views: number; channelTitle: string }[]> {
    try {
      const searchRes = await this.youtube.search.list({
        part: ['snippet'],
        q: query,
        type: ['video'],
        videoDuration: 'short',
        regionCode: 'KR',
        relevanceLanguage: 'ko',
        order: 'viewCount',
        maxResults,
      });
      const ids = (searchRes.data.items ?? []).map((i) => i.id?.videoId).filter(Boolean) as string[];
      if (!ids.length) return [];
      const statsRes = await this.youtube.videos.list({ part: ['statistics', 'snippet'], id: ids });
      return (statsRes.data.items ?? []).map((v) => ({
        id: v.id ?? '',
        title: v.snippet?.title ?? '',
        views: parseInt(v.statistics?.viewCount ?? '0', 10),
        channelTitle: v.snippet?.channelTitle ?? '',
      })).sort((a, b) => b.views - a.views);
    } catch (err) {
      this.logger.warn(`쇼츠 검색 실패 (${query}): ${err instanceof Error ? err.message : String(err)}`);
      return [];
    }
  }

  // 재업로드 위험 확인용 — 같은 영상이 유튜브에 이미 있는지 (제한 없이 관련도순)
  async searchAny(query: string, maxResults = 10): Promise<{ title: string; channelTitle: string; url: string }[]> {
    try {
      const res = await this.youtube.search.list({ part: ['snippet'], q: query, type: ['video'], maxResults });
      return (res.data.items ?? []).filter((i) => i.id?.videoId).map((i) => ({
        title: i.snippet?.title ?? '', channelTitle: i.snippet?.channelTitle ?? '', url: `https://www.youtube.com/watch?v=${i.id!.videoId}`,
      }));
    } catch (err) {
      this.logger.warn(`유튜브 중복 검색 실패 (${query}): ${err instanceof Error ? err.message : String(err)}`);
      return [];
    }
  }

  // 올인포월드 후보 — 해외(비한국) 쇼츠만: 영어권 검색 + 한글 제목·한국 채널 제외, 조회수순
  async searchForeignShorts(query: string, maxResults = 15): Promise<{ id: string; title: string; description: string; channelTitle: string; channelId: string; views: number; subscribers: number; thumb: string }[]> {
    try {
      const res = await this.youtube.search.list({
        part: ['snippet'], q: query, type: ['video'], videoDuration: 'short',
        regionCode: 'US', relevanceLanguage: 'en', order: 'viewCount', maxResults,
      });
      const items = (res.data.items ?? []).filter((i) => i.id?.videoId);
      if (!items.length) return [];
      const hangul = /[\uAC00-\uD7A3]/;
      // 영상 사용권 판매 회사(ViralHog·Jukin 계열 등)는 DM 허락이 아니라 유료 라이선스 대상 → 제외 (12/01 사용자 요청)
      const licensor = /viralhog|jukin|failarmy|people are awesome|pet collective|newsflare|storyful|caters|rumble|viral ?snare|licens(e|ing)@|to license|for licensing|licensing (inquiries|requests)/i;
      const [stats, chans] = await Promise.all([
        this.youtube.videos.list({ part: ['statistics', 'snippet'], id: items.map((i) => i.id!.videoId!) }),
        this.youtube.channels.list({ part: ['snippet', 'statistics'], id: [...new Set(items.map((i) => i.snippet?.channelId).filter(Boolean) as string[])] }),
      ]);
      const country = new Map((chans.data.items ?? []).map((c) => [c.id!, c.snippet?.country ?? '']));
      const subs = new Map((chans.data.items ?? []).map((c) => [c.id!, parseInt(c.statistics?.subscriberCount ?? '0', 10)]));
      // 방송사·언론·대형 브랜드는 DM 허락이 사실상 불가 + 재미 소재가 아님 (12/03 사용자: "재밌는 게 없다") → 제외
      const media = /news|bbc|abc|cnn|nbc|cbs|fox|reuters|associated press|\bap\b|guardian|times|post|vice|insider|bloomberg|national geographic|nat ?geo|discovery|gopro|smithsonian|pbs|sky|euronews|dw\b|al jazeera|wion|today|tonight|channel \d/i;
      return (stats.data.items ?? [])
        .filter((v) => !hangul.test(v.snippet?.title ?? '') && !hangul.test(v.snippet?.channelTitle ?? '') && country.get(v.snippet?.channelId ?? '') !== 'KR')
        .filter((v) => !licensor.test(`${v.snippet?.channelTitle ?? ''} ${v.snippet?.description ?? ''}`))
        // 구독자 300만 이하 개인·소규모 크리에이터만 (허락받을 가능성)
        .filter((v) => !media.test(v.snippet?.channelTitle ?? '') && (subs.get(v.snippet?.channelId ?? '') ?? 0) <= 3_000_000)
        .map((v) => ({
          id: v.id!, title: v.snippet?.title ?? '', description: (v.snippet?.description ?? '').slice(0, 500),
          channelTitle: v.snippet?.channelTitle ?? '', channelId: v.snippet?.channelId ?? '',
          views: parseInt(v.statistics?.viewCount ?? '0', 10),
          subscribers: subs.get(v.snippet?.channelId ?? '') ?? 0,
          thumb: v.snippet?.thumbnails?.high?.url ?? v.snippet?.thumbnails?.default?.url ?? '',
        }));
    } catch (err) {
      this.logger.warn(`해외 쇼츠 검색 실패 (${query}): ${err instanceof Error ? err.message : String(err)}`);
      return [];
    }
  }

  async getVideoStats(videoIds: string[]): Promise<Record<string, { views: number; likes: number; comments: number }>> {
    if (!videoIds.length) return {};
    const res = await this.youtube.videos.list({
      part: ['statistics', 'snippet'],
      id: videoIds,
    });
    const result: Record<string, { views: number; likes: number; comments: number }> = {};
    for (const item of res.data.items ?? []) {
      if (!item.id) continue;
      result[item.id] = {
        views: parseInt(item.statistics?.viewCount ?? '0', 10),
        likes: parseInt(item.statistics?.likeCount ?? '0', 10),
        comments: parseInt(item.statistics?.commentCount ?? '0', 10),
      };
    }
    return result;
  }

  // 시청 유지율 (YouTube Analytics API) — Shorts 2차 확산의 핵심 지표
  // 스코프 yt-analytics.readonly 필요. 기존 refresh_token에 없으면 403 → {} 반환 (재인증 전까지 graceful)
  async getRetentionStats(
    videoIds: string[],
    channel: ChannelId = 'main',
  ): Promise<Record<string, { avgViewPercentage: number; avgViewDurationSec: number }>> {
    if (!videoIds.length) return {};
    const analytics = google.youtubeAnalytics({ version: 'v2', auth: this.client(channel).auth });
    const result: Record<string, { avgViewPercentage: number; avgViewDurationSec: number }> = {};
    const endDate = new Date().toISOString().slice(0, 10);
    try {
      for (let i = 0; i < videoIds.length; i += 200) {
        const res = await analytics.reports.query({
          ids: 'channel==MINE',
          startDate: '2025-01-01',
          endDate,
          metrics: 'averageViewDuration,averageViewPercentage',
          dimensions: 'video',
          filters: `video==${videoIds.slice(i, i + 200).join(',')}`,
          maxResults: 200,
        });
        for (const row of res.data.rows ?? []) {
          const [id, avd, avp] = row as [string, number, number];
          result[id] = { avgViewDurationSec: Math.round(Number(avd)), avgViewPercentage: Math.round(Number(avp) * 10) / 10 };
        }
      }
    } catch (e: any) {
      const msg = e?.response?.data?.error?.message ?? e?.message ?? String(e);
      this.logger.warn(`시청 유지율 조회 실패 (yt-analytics.readonly 스코프 재인증 필요할 수 있음 → /youtube/auth): ${String(msg).slice(0, 150)}`);
      return {};
    }
    return result;
  }

  // 채널 일별 조회수 × 유입 경로 (YouTube Analytics) — rows: [day, insightTrafficSourceType, views]
  // 스코프 yt-analytics.readonly 필요. 실패 시 [] (분석은 계속)
  async getChannelDailyBySource(days = 60, channel: ChannelId = 'main'): Promise<[string, string, number][]> {
    if (!this.clients.has(channel)) return [];
    const analytics = google.youtubeAnalytics({ version: 'v2', auth: this.client(channel).auth });
    const end = new Date();
    const start = new Date(end.getTime() - days * 86400000);
    try {
      const res = await analytics.reports.query({
        ids: 'channel==MINE',
        startDate: start.toISOString().slice(0, 10),
        endDate: end.toISOString().slice(0, 10),
        metrics: 'views',
        dimensions: 'day,insightTrafficSourceType',
        sort: 'day',
      });
      return (res.data.rows ?? []).map((r) => [String(r[0]), String(r[1]), Number(r[2])] as [string, string, number]);
    } catch (e: any) {
      this.logger.warn(`유입 경로 조회 실패: ${String(e?.response?.data?.error?.message ?? e?.message ?? e).slice(0, 150)}`);
      return [];
    }
  }

  // 목표 추적: 채널 구독자·총 조회·영상 수
  async getChannelStats(channel: ChannelId = 'main'): Promise<{ subscribers: number; views: number; videos: number } | null> {
    if (!this.clients.has(channel)) return null;
    try {
      const c = (await this.client(channel).yt.channels.list({ part: ['statistics'], mine: true })).data.items?.[0];
      return { subscribers: Number(c?.statistics?.subscriberCount ?? 0), views: Number(c?.statistics?.viewCount ?? 0), videos: Number(c?.statistics?.videoCount ?? 0) };
    } catch (e) {
      this.logger.warn(`채널 통계 실패 [${channel}]: ${e instanceof Error ? e.message : e}`);
      return null;
    }
  }

  // 목표 추적: 최근 N일 일별 조회·구독 증감 (Analytics, 집계 지연 2~3일)
  async getDailyGrowth(channel: ChannelId = 'main', days = 10): Promise<{ day: string; views: number; subs: number }[]> {
    if (!this.clients.has(channel)) return [];
    const analytics = google.youtubeAnalytics({ version: 'v2', auth: this.client(channel).auth });
    const end = new Date();
    const start = new Date(end.getTime() - days * 86400000);
    try {
      const res = await analytics.reports.query({
        ids: 'channel==MINE', startDate: start.toISOString().slice(0, 10), endDate: end.toISOString().slice(0, 10),
        metrics: 'views,subscribersGained,subscribersLost', dimensions: 'day', sort: 'day',
      });
      return (res.data.rows ?? []).map((r) => ({ day: String(r[0]), views: Number(r[1]), subs: Number(r[2]) - Number(r[3]) }));
    } catch (e: any) {
      this.logger.warn(`일별 성장 조회 실패 [${channel}]: ${String(e?.message ?? e).slice(0, 120)}`);
      return [];
    }
  }

  // 업로드 직후 채널 주인 댓글 (참여 유도 질문). YouTube API는 고정(pin)을 지원하지 않음 → 고정은 Studio에서 수동
  async postComment(videoId: string, text: string, channel: ChannelId = 'main'): Promise<boolean> {
    try {
      await this.client(channel).yt.commentThreads.insert({
        part: ['snippet'],
        requestBody: { snippet: { videoId, topLevelComment: { snippet: { textOriginal: text } } } },
      });
      this.logger.log(`댓글 작성 [${channel}] ${videoId}: ${text.slice(0, 40)}`);
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`댓글 작성 실패 [${channel}] ${videoId}: ${msg}${/insufficient permission/i.test(msg) ? ' → /youtube/auth 재인증 필요 (youtube.force-ssl 권한)' : ''}`);
      return false;
    }
  }

  async setThumbnail(videoId: string, thumbnailPath: string, channel: ChannelId = 'main'): Promise<void> {
    try {
      await this.client(channel).yt.thumbnails.set({
        videoId,
        media: {
          mimeType: path.extname(thumbnailPath).toLowerCase() === '.png' ? 'image/png' : 'image/jpeg',
          body: fs.createReadStream(thumbnailPath),
        },
      });
      this.logger.log(`썸네일 설정 완료: ${videoId}`);
    } catch (err) {
      this.logger.warn(`썸네일 설정 실패 (채널 미인증 가능): ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  async deleteVideo(videoId: string, channel: ChannelId = 'main'): Promise<{ success: boolean }> {
    this.logger.log(`YouTube 영상 삭제 [${channel}]: ${videoId}`);
    await this.client(channel).yt.videos.delete({ id: videoId });
    return { success: true };
  }

  getAuthUrl(): string {
    return this.oauth2Client.generateAuthUrl({
      access_type: 'offline',
      prompt: 'consent',
      scope: [
        'https://www.googleapis.com/auth/youtube',
        'https://www.googleapis.com/auth/youtube.upload',
        'https://www.googleapis.com/auth/youtubepartner',
        'https://www.googleapis.com/auth/yt-analytics.readonly', // 시청 유지율 조회
        'https://www.googleapis.com/auth/youtube.force-ssl', // 댓글 작성 (12/11 "Insufficient Permission" — 재인증 필요)
      ],
    });
  }

  async exchangeCodeForRefreshToken(code: string): Promise<string> {
    const { tokens } = await this.oauth2Client.getToken(code);
    return tokens.refresh_token ?? '';
  }
}
