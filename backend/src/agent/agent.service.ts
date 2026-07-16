import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import { google, youtube_v3 } from 'googleapis';
import { UploadsService } from '../uploads/uploads.service';
import { YOUTUBE_AGENT_TOOLS } from './tools/youtube.tools';
import { CATEGORIES } from '../content/content.service';

export interface AgentReport {
  summary: string;
  topPerformingCategory: string;
  weakCategory: string;
  trendingTopics: string[];
  recommendations: string[];
  nextWeekStrategy: string;
}

@Injectable()
export class AgentService {
  private readonly logger = new Logger(AgentService.name);
  private readonly client: Anthropic;
  private readonly youtube: youtube_v3.Youtube;

  constructor(
    private readonly config: ConfigService,
    private readonly uploads: UploadsService,
  ) {
    this.client = new Anthropic({ apiKey: config.getOrThrow('ANTHROPIC_API_KEY') });

    const oauth2Client = new google.auth.OAuth2(
      config.getOrThrow('YOUTUBE_CLIENT_ID'),
      config.getOrThrow('YOUTUBE_CLIENT_SECRET'),
      config.getOrThrow('YOUTUBE_REDIRECT_URI'),
    );
    oauth2Client.setCredentials({ refresh_token: config.get('YOUTUBE_REFRESH_TOKEN') });
    this.youtube = google.youtube({ version: 'v3', auth: oauth2Client });
  }

  // ─── 도구 실행 로직 ──────────────────────────────────────────────────

  private async executeTool(name: string, input: Record<string, unknown>): Promise<unknown> {
    switch (name) {
      case 'search_trending_shorts':
        return this.searchTrendingShorts(input.query as string, (input.maxResults as number) ?? 10);

      case 'get_channel_videos':
        return this.getChannelVideos((input.maxResults as number) ?? 10);

      case 'get_upload_db_history':
        return this.getUploadHistory((input.days as number) ?? 30);

      case 'search_competitor_channels':
        return this.searchCompetitorChannels(
          input.category as string,
          (input.maxResults as number) ?? 5,
        );

      case 'get_video_details':
        return this.getVideoDetails(input.videoId as string);

      default:
        throw new Error(`알 수 없는 도구: ${name}`);
    }
  }

  // ─── 주간 채널 분석 실행 ─────────────────────────────────────────────

  async runChannelAnalysis(): Promise<AgentReport> {
    this.logger.log('=== 채널 관리 에이전트 실행 시작 ===');

    const categoryNames = CATEGORIES.map((c) => c.name).join(', ');

    const messages: Anthropic.MessageParam[] = [
      {
        role: 'user',
        content: `당신은 YouTube 채널 전문 관리 에이전트입니다.

현재 채널은 한국어 쇼츠를 자동으로 생성/업로드하는 채널입니다.
운영 카테고리: ${categoryNames}

아래 작업을 수행하고 한국어로 종합 보고서를 작성해주세요:

1. 각 카테고리의 트렌딩 쇼츠 검색 (search_trending_shorts)
2. 우리 채널의 최근 업로드 영상 확인 (get_channel_videos)
3. DB 업로드 기록 분석 (get_upload_db_history)
4. 경쟁 채널 2-3개 분석 (search_competitor_channels)

분석 완료 후 JSON 형식으로 보고서를 작성하세요:
{
  "summary": "채널 현황 종합 요약 (3-4문장)",
  "topPerformingCategory": "가장 성과가 좋은 카테고리",
  "weakCategory": "개선이 필요한 카테고리",
  "trendingTopics": ["현재 트렌딩 주제 5개"],
  "recommendations": ["구체적인 개선 권고사항 5가지"],
  "nextWeekStrategy": "다음 주 콘텐츠 전략 (2-3문장)"
}`,
      },
    ];

    // 에이전트 루프 (tool_use가 없을 때까지 반복)
    while (true) {
      const response = await this.client.messages.create({
        model: 'claude-sonnet-4-6',
        max_tokens: 4096,
        tools: YOUTUBE_AGENT_TOOLS,
        messages,
      });

      messages.push({ role: 'assistant', content: response.content });

      if (response.stop_reason === 'end_turn') {
        // 최종 텍스트에서 JSON 파싱
        const textBlock = response.content.find((b) => b.type === 'text');
        if (!textBlock || textBlock.type !== 'text') {
          throw new Error('에이전트 최종 응답 없음');
        }
        const jsonMatch = textBlock.text.match(/\{[\s\S]*\}/);
        if (!jsonMatch) throw new Error('보고서 파싱 실패');

        this.logger.log('=== 채널 분석 완료 ===');
        return JSON.parse(jsonMatch[0]) as AgentReport;
      }

      if (response.stop_reason === 'tool_use') {
        const toolResults: Anthropic.ToolResultBlockParam[] = [];

        for (const block of response.content) {
          if (block.type !== 'tool_use') continue;

          this.logger.log(`도구 실행: ${block.name}`);
          try {
            const result = await this.executeTool(block.name, block.input as Record<string, unknown>);
            toolResults.push({
              type: 'tool_result',
              tool_use_id: block.id,
              content: JSON.stringify(result),
            });
          } catch (err) {
            toolResults.push({
              type: 'tool_result',
              tool_use_id: block.id,
              content: `오류: ${err instanceof Error ? err.message : String(err)}`,
              is_error: true,
            });
          }
        }

        messages.push({ role: 'user', content: toolResults });
      }
    }
  }

  // ─── 도구 구현체 ─────────────────────────────────────────────────────

  private async searchTrendingShorts(query: string, maxResults: number) {
    const res = await this.youtube.search.list({
      part: ['snippet'],
      q: `${query} shorts`,
      type: ['video'],
      videoDuration: 'short',
      order: 'viewCount',
      relevanceLanguage: 'ko',
      maxResults,
    });

    return (res.data.items ?? []).map((item) => ({
      title: item.snippet?.title,
      channel: item.snippet?.channelTitle,
      publishedAt: item.snippet?.publishedAt,
      videoId: item.id?.videoId,
    }));
  }

  private async getChannelVideos(maxResults: number) {
    // 자신의 채널 영상 조회 (업로드된 영상 기준)
    const channelRes = await this.youtube.channels.list({
      part: ['contentDetails', 'statistics'],
      mine: true,
    });

    const stats = channelRes.data.items?.[0]?.statistics;
    const uploadsPlaylistId =
      channelRes.data.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;

    if (!uploadsPlaylistId) {
      return { channelStats: stats, videos: [] };
    }

    const videosRes = await this.youtube.playlistItems.list({
      part: ['snippet', 'contentDetails'],
      playlistId: uploadsPlaylistId,
      maxResults,
    });

    const videoIds = (videosRes.data.items ?? [])
      .map((i) => i.contentDetails?.videoId)
      .filter(Boolean) as string[];

    if (videoIds.length === 0) return { channelStats: stats, videos: [] };

    const statsRes = await this.youtube.videos.list({
      part: ['statistics', 'snippet'],
      id: videoIds,
    });

    return {
      channelStats: {
        subscribers: stats?.subscriberCount,
        totalViews: stats?.viewCount,
        videoCount: stats?.videoCount,
      },
      videos: (statsRes.data.items ?? []).map((v) => ({
        title: v.snippet?.title,
        publishedAt: v.snippet?.publishedAt,
        views: v.statistics?.viewCount,
        likes: v.statistics?.likeCount,
        comments: v.statistics?.commentCount,
        videoId: v.id,
      })),
    };
  }

  private async getUploadHistory(days: number) {
    const allUploads = await this.uploads.findAll({ take: 100 });
    const cutoff = new Date(Date.now() - days * 86_400_000);
    const recent = allUploads.filter((u) => new Date(u.createdAt) >= cutoff);

    const byCategory = CATEGORIES.map((cat) => {
      const catUploads = recent.filter((u) => u.category === cat.name);
      const published = catUploads.filter((u) => u.status === 'PUBLISHED');
      return {
        category: cat.name,
        total: catUploads.length,
        published: published.length,
        failed: catUploads.filter((u) => u.status === 'FAILED').length,
        successRate: catUploads.length > 0
          ? Math.round((published.length / catUploads.length) * 100)
          : 0,
      };
    });

    return { period: `최근 ${days}일`, total: recent.length, byCategory };
  }

  private async searchCompetitorChannels(category: string, maxResults: number) {
    const res = await this.youtube.search.list({
      part: ['snippet'],
      q: `${category} 한국 쇼츠 채널`,
      type: ['channel'],
      relevanceLanguage: 'ko',
      maxResults,
    });

    const channelIds = (res.data.items ?? [])
      .map((i) => i.id?.channelId)
      .filter(Boolean) as string[];

    if (channelIds.length === 0) return [];

    const detailRes = await this.youtube.channels.list({
      part: ['snippet', 'statistics'],
      id: channelIds,
    });

    return (detailRes.data.items ?? []).map((ch) => ({
      name: ch.snippet?.title,
      subscribers: ch.statistics?.subscriberCount,
      videoCount: ch.statistics?.videoCount,
      totalViews: ch.statistics?.viewCount,
    }));
  }

  private async getVideoDetails(videoId: string) {
    const res = await this.youtube.videos.list({
      part: ['snippet', 'statistics', 'contentDetails'],
      id: [videoId],
    });

    const video = res.data.items?.[0];
    if (!video) throw new Error(`영상을 찾을 수 없음: ${videoId}`);

    return {
      title: video.snippet?.title,
      description: video.snippet?.description,
      tags: video.snippet?.tags,
      duration: video.contentDetails?.duration,
      views: video.statistics?.viewCount,
      likes: video.statistics?.likeCount,
      comments: video.statistics?.commentCount,
    };
  }
}
