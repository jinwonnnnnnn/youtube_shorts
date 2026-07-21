import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import { YoutubeService } from '../youtube/youtube.service';
import { UploadsService } from '../uploads/uploads.service';

// 카테고리별 한국 쇼츠 검색 키워드 (벤치마킹용)
const BENCHMARK_QUERIES: Record<string, string[]> = {
  'AI & Technology': ['AI 꿀팁 쇼츠', 'ChatGPT 활용법', '생산성 앱 추천'],
  'Finance Tips':    ['재테크 쇼츠', '주식 투자 팁', '절약 꿀팁 쇼츠'],
  'Health & Fitness':['다이어트 쇼츠', '운동 루틴 쇼츠', '건강 꿀팁'],
  'Life Hacks':      ['생활꿀팁 쇼츠', '집안일 꿀팁', '시간절약 팁'],
  'Quick Facts':     ['잡학지식 쇼츠', '심리학 꿀팁', '놀라운 사실 쇼츠'],
};

export interface VideoPerformance {
  youtubeId: string;
  title: string;
  category: string;
  views: number;
  likes: number;
  comments: number;
  uploadedAt: string;
}

export interface CompetitorVideo {
  title: string;
  views: number;
  channelTitle: string;
  category: string;
}

export interface ChannelInsight {
  topCategories: { name: string; avgViews: number }[];
  titlePatterns: string[];
  contentRecommendations: string[];
  promptHints: string;
  analyzedAt: string;
  videoCount: number;
  avgViews: number;
  topVideos: VideoPerformance[];
  topCompetitors: CompetitorVideo[]; // 경쟁 채널 상위 영상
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
    this.logger.log('채널 성과 분석 시작 (경쟁 채널 벤치마킹 포함)...');

    // 1. DB에서 게시된 영상 목록
    const uploads = await this.uploads.findAll({ take: 50 });
    const published = uploads.filter((u) => u.status === 'PUBLISHED' && u.youtubeId);

    // 2. 내 채널 YouTube 통계
    let performances: VideoPerformance[] = [];
    let avgViews = 0;
    let categoryAvg: { name: string; avgViews: number }[] = [];

    if (published.length >= 2) {
      const videoIds = published.map((u) => u.youtubeId!).slice(0, 30);
      const statsMap: Record<string, { views: number; likes: number; comments: number }> =
        await this.youtube.getVideoStats(videoIds).catch(() => ({}));

      performances = published.map((u) => ({
        youtubeId: u.youtubeId!,
        title: u.title,
        category: u.category,
        views: statsMap[u.youtubeId!]?.views ?? 0,
        likes: statsMap[u.youtubeId!]?.likes ?? 0,
        comments: statsMap[u.youtubeId!]?.comments ?? 0,
        uploadedAt: (u.uploadedAt ?? u.createdAt).toString(),
      }));

      avgViews = performances.reduce((s, v) => s + v.views, 0) / performances.length;

      const categoryStats = performances.reduce<Record<string, number[]>>((acc, v) => {
        if (!acc[v.category]) acc[v.category] = [];
        acc[v.category].push(v.views);
        return acc;
      }, {});
      categoryAvg = Object.entries(categoryStats).map(([name, views]) => ({
        name,
        avgViews: Math.round(views.reduce((a, b) => a + b, 0) / views.length),
      })).sort((a, b) => b.avgViews - a.avgViews);
    }

    this.performances = performances;

    // 3. 경쟁 채널 벤치마킹 — 카테고리별 한국 쇼츠 상위 영상 수집
    this.logger.log('경쟁 채널 쇼츠 검색 중...');
    const allCompetitors: CompetitorVideo[] = [];
    const competitorByCategory: Record<string, { title: string; views: number; channelTitle: string }[]> = {};

    for (const [category, queries] of Object.entries(BENCHMARK_QUERIES)) {
      const categoryResults: { title: string; views: number; channelTitle: string }[] = [];
      for (const query of queries.slice(0, 2)) { // API 쿼터 절약: 쿼리 2개만
        const results = await this.youtube.searchTopShorts(query, 5);
        for (const r of results) {
          categoryResults.push({ title: r.title, views: r.views, channelTitle: r.channelTitle });
          allCompetitors.push({ title: r.title, views: r.views, channelTitle: r.channelTitle, category });
        }
        // API 과부하 방지
        await new Promise((r) => setTimeout(r, 500));
      }
      // 조회수 내림차순 상위 5개만
      competitorByCategory[category] = categoryResults
        .sort((a, b) => b.views - a.views)
        .slice(0, 5);
    }

    const topCompetitors = [...allCompetitors]
      .sort((a, b) => b.views - a.views)
      .slice(0, 20);

    // 4. Claude 통합 분석 (내 채널 + 경쟁 채널)
    const sorted = [...performances].sort((a, b) => b.views - a.views);

    const myChannelSection = performances.length >= 2
      ? `## 내 채널 성과
총 ${performances.length}개 영상, 평균 조회수 ${Math.round(avgViews).toLocaleString()}회

상위 영상:
${sorted.slice(0, 8).map((v, i) =>
  `${i + 1}. [${v.category}] "${v.title}" — 조회수 ${v.views.toLocaleString()}, 좋아요 ${v.likes}`
).join('\n')}

카테고리별 평균:
${categoryAvg.map((c) => `- ${c.name}: ${c.avgViews.toLocaleString()}회`).join('\n')}`
      : '## 내 채널\n아직 게시된 영상이 부족합니다. 경쟁 채널 데이터 중심으로 분석해주세요.';

    const competitorSection = Object.entries(competitorByCategory)
      .map(([cat, videos]) => {
        if (!videos.length) return null;
        const topVids = videos.slice(0, 5).map((v) =>
          `  - "${v.title}" (${v.channelTitle}) — ${v.views.toLocaleString()}회`
        ).join('\n');
        return `[${cat}]\n${topVids}`;
      })
      .filter(Boolean)
      .join('\n\n');

    const prompt = `당신은 유튜브 쇼츠 전략 컨설턴트입니다. 한국 쇼츠 시장에서 이미 검증된 채널들의 패턴을 분석하여 새 채널의 콘텐츠 전략을 수립해주세요.

${myChannelSection}

## 한국 쇼츠 시장 벤치마킹 (카테고리별 조회수 상위 영상)
${competitorSection || '검색 결과 없음'}

**분석 포인트:**
1. 조회수 높은 경쟁 영상들의 제목 패턴 (숫자, 질문형, 감탄사, 키워드)
2. 어떤 카테고리/주제가 시장에서 검증되었는가
3. 내 채널이 벤치마킹해야 할 구체적 전략
4. 실제로 쓸 수 있는 제목 후크 패턴

JSON만 응답하세요:
{
  "titlePatterns": ["검증된 제목 패턴 3~5가지 (예: '숫자+단위+효과' 패턴 등)"],
  "contentRecommendations": ["경쟁 채널 벤치마킹 기반 구체적 콘텐츠 전략 4~6가지"],
  "promptHints": "콘텐츠 생성 AI에게 줄 핵심 지침 — 경쟁 채널에서 검증된 제목 공식과 콘텐츠 구조를 구체적으로 명시 (3~4문장)"
}`;

    const message = await this.client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 1200,
      messages: [{ role: 'user', content: prompt }],
    });

    const text = message.content[0].type === 'text' ? message.content[0].text : '';
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    const json = jsonMatch ? JSON.parse(jsonMatch[0]) : {};

    const insight: ChannelInsight = {
      topCategories: categoryAvg,
      titlePatterns: json.titlePatterns ?? [],
      contentRecommendations: json.contentRecommendations ?? [],
      promptHints: json.promptHints ?? '',
      analyzedAt: new Date().toISOString(),
      videoCount: performances.length,
      avgViews: Math.round(avgViews),
      topVideos: sorted.slice(0, 5),
      topCompetitors,
    };

    this.insight = insight;
    this.logger.log(
      `분석 완료: 내 채널 ${performances.length}개, 경쟁 영상 ${allCompetitors.length}개 수집`,
    );
    return insight;
  }

  getInsight(): ChannelInsight | null {
    return this.insight;
  }

  getPerformances(): VideoPerformance[] {
    return this.performances;
  }
}
