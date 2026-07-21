import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import { YoutubeService } from '../youtube/youtube.service';
import { UploadsService } from '../uploads/uploads.service';

export interface VideoPerformance {
  youtubeId: string;
  title: string;
  category: string;
  views: number;
  likes: number;
  comments: number;
  uploadedAt: string;
}

export interface ChannelInsight {
  topCategories: { name: string; avgViews: number }[];
  titlePatterns: string[];
  contentRecommendations: string[];
  promptHints: string; // 콘텐츠 생성 프롬프트에 직접 삽입
  analyzedAt: string;
  videoCount: number;
  avgViews: number;
  topVideos: VideoPerformance[];
}

@Injectable()
export class AnalyticsService implements OnModuleInit {
  private readonly logger = new Logger(AnalyticsService.name);
  private readonly client: Anthropic;
  private insight: ChannelInsight | null = null;
  private performances: VideoPerformance[] = [];

  constructor(
    private readonly youtube: YoutubeService,
    private readonly uploads: UploadsService,
    private readonly config: ConfigService,
  ) {
    this.client = new Anthropic({ apiKey: config.getOrThrow('ANTHROPIC_API_KEY') });
  }

  async onModuleInit() {
    // 서버 시작 후 1분 뒤 첫 분석 (비동기, 실패 무시)
    setTimeout(() => this.analyze().catch(() => {}), 60_000);
  }

  // 매주 월요일 04:00 KST (일요일 19:00 UTC)
  @Cron('0 19 * * 0', { timeZone: 'UTC' })
  async scheduledAnalyze() {
    await this.analyze().catch((e) =>
      this.logger.warn(`정기 분석 실패: ${e.message}`),
    );
  }

  async analyze(): Promise<ChannelInsight> {
    this.logger.log('채널 성과 분석 시작...');

    // 1. DB에서 게시된 영상 목록
    const uploads = await this.uploads.findAll({ take: 50 });
    const published = uploads.filter(
      (u) => u.status === 'PUBLISHED' && u.youtubeId,
    );

    if (published.length < 2) {
      this.logger.warn('분석할 영상이 부족합니다 (최소 2개 필요)');
      const empty: ChannelInsight = {
        topCategories: [], titlePatterns: [], contentRecommendations: [],
        promptHints: '', analyzedAt: new Date().toISOString(),
        videoCount: published.length, avgViews: 0, topVideos: [],
      };
      this.insight = empty;
      return empty;
    }

    // 2. YouTube API로 통계 조회
    const videoIds = published.map((u) => u.youtubeId!).slice(0, 30);
    const statsMap: Record<string, { views: number; likes: number; comments: number }> =
      await this.youtube.getVideoStats(videoIds).catch(() => ({}));

    const performances: VideoPerformance[] = published.map((u) => ({
      youtubeId: u.youtubeId!,
      title: u.title,
      category: u.category,
      views: statsMap[u.youtubeId!]?.views ?? 0,
      likes: statsMap[u.youtubeId!]?.likes ?? 0,
      comments: statsMap[u.youtubeId!]?.comments ?? 0,
      uploadedAt: (u.uploadedAt ?? u.createdAt).toString(),
    }));

    this.performances = performances;
    const avgViews = performances.reduce((s, v) => s + v.views, 0) / performances.length;
    const sorted = [...performances].sort((a, b) => b.views - a.views);

    // 3. Claude로 패턴 분석
    const topList = sorted.slice(0, 10).map((v, i) =>
      `${i + 1}. [${v.category}] "${v.title}" — 조회수 ${v.views.toLocaleString()}, 좋아요 ${v.likes}`,
    ).join('\n');
    const bottomList = sorted.slice(-5).map((v, i) =>
      `${i + 1}. [${v.category}] "${v.title}" — 조회수 ${v.views.toLocaleString()}`,
    ).join('\n');

    const categoryStats = performances.reduce<Record<string, number[]>>((acc, v) => {
      if (!acc[v.category]) acc[v.category] = [];
      acc[v.category].push(v.views);
      return acc;
    }, {});
    const categoryAvg = Object.entries(categoryStats).map(([name, views]) => ({
      name,
      avgViews: Math.round(views.reduce((a, b) => a + b, 0) / views.length),
    })).sort((a, b) => b.avgViews - a.avgViews);

    const message = await this.client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 1000,
      messages: [{
        role: 'user',
        content: `당신은 유튜브 쇼츠 전문 분석가입니다. 아래 채널 성과 데이터를 분석해주세요.

총 영상 수: ${performances.length}개
평균 조회수: ${Math.round(avgViews).toLocaleString()}

📈 상위 영상 (조회수 순):
${topList}

📉 하위 영상:
${bottomList}

카테고리별 평균 조회수:
${categoryAvg.map((c) => `- ${c.name}: ${c.avgViews.toLocaleString()}회`).join('\n')}

JSON만 응답하세요:
{
  "titlePatterns": ["잘 되는 제목의 특징 2~4가지"],
  "contentRecommendations": ["다음 영상에 반영할 구체적 제안 3~5가지"],
  "promptHints": "앞으로 콘텐츠 생성 시 반드시 반영할 핵심 지침 (2~3문장, 구체적 수치 포함)"
}`,
      }],
    });

    const text = message.content[0].type === 'text' ? message.content[0].text : '';
    const json = JSON.parse(text.match(/\{[\s\S]*\}/)![0]);

    const insight: ChannelInsight = {
      topCategories: categoryAvg,
      titlePatterns: json.titlePatterns ?? [],
      contentRecommendations: json.contentRecommendations ?? [],
      promptHints: json.promptHints ?? '',
      analyzedAt: new Date().toISOString(),
      videoCount: performances.length,
      avgViews: Math.round(avgViews),
      topVideos: sorted.slice(0, 5),
    };

    this.insight = insight;
    this.logger.log(`분석 완료: ${performances.length}개 영상, 평균 ${Math.round(avgViews)}회`);
    return insight;
  }

  getInsight(): ChannelInsight | null {
    return this.insight;
  }

  getPerformances(): VideoPerformance[] {
    return this.performances;
  }
}
