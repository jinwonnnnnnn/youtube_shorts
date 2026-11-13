import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import { YoutubeService } from '../youtube/youtube.service';
import { UploadsService } from '../uploads/uploads.service';

const BENCHMARK_QUERIES: Record<string, string[]> = {
  '웃긴썰':        ['웃긴썰 쇼츠', '공감썰 쇼츠', '직장 황당 실화', '알바 황당썰'],
  '이거누구잘못임?': ['이거누구잘못임 쇼츠', '연애갈등 쇼츠', '데이트 썰 쇼츠', '커플 싸움 쇼츠'],
  '유익한영상':     ['재테크 꿀팁 쇼츠', '심리학 쇼츠', '잡학지식 쇼츠', '생활꿀팁 쇼츠'],
};

export interface VideoPerformance {
  youtubeId: string;
  title: string;
  category: string;
  views: number;
  likes: number;
  comments: number;
  uploadedAt: string;
  engagementRate: number; // likes / views * 100
  viewsPerDay: number;    // 일당 조회수 (기간 정규화)
  daysOld: number;
  avgViewPercentage?: number;  // 평균 시청 비율(%) — YouTube Analytics, 재인증 전엔 없음
  avgViewDurationSec?: number; // 평균 시청 시간(초)
}

export interface CompetitorVideo {
  title: string;
  views: number;
  channelTitle: string;
  category: string;
}

export interface ChannelInsight {
  topCategories: { name: string; avgViews: number; avgEngagement: number }[];
  titlePatterns: string[];
  contentRecommendations: string[];
  recommendedTopics: string[];     // 다음 콘텐츠 구체적 제목 제안
  bestPostingHour: string;         // 가장 조회수 높은 업로드 시간대
  promptHints: string;
  analyzedAt: string;
  videoCount: number;
  avgViews: number;
  avgEngagement: number;
  topVideos: VideoPerformance[];
  topCompetitors: CompetitorVideo[];
  competitorByCategory: Record<string, CompetitorVideo[]>;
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
    setTimeout(() => this.analyze().catch(() => {}), 60_000);
  }

  @Cron('0 19 * * 0', { timeZone: 'UTC' })
  async scheduledAnalyze() {
    await this.analyze().catch((e) =>
      this.logger.warn(`정기 분석 실패: ${e.message}`),
    );
  }

  async analyze(): Promise<ChannelInsight> {
    this.logger.log('채널 성과 분석 시작...');

    // 1. DB → 게시된 영상 목록
    const uploads = await this.uploads.findAll({ take: 100 });
    const published = uploads.filter((u) => u.status === 'PUBLISHED' && u.youtubeId);

    // 2. YouTube 통계 수집
    let performances: VideoPerformance[] = [];
    let avgViews = 0;
    let avgEngagement = 0;
    let categoryAvg: { name: string; avgViews: number; avgEngagement: number }[] = [];

    if (published.length >= 2) {
      const videoIds = published.map((u) => u.youtubeId!).slice(0, 30);
      const statsMap: Record<string, { views: number; likes: number; comments: number }> =
        await this.youtube.getVideoStats(videoIds).catch(() => ({}));
      const retention = await this.youtube.getRetentionStats(videoIds).catch(() => ({} as Record<string, { avgViewPercentage: number; avgViewDurationSec: number }>));

      const now = Date.now();
      performances = published.map((u) => {
        const views = statsMap[u.youtubeId!]?.views ?? 0;
        const likes = statsMap[u.youtubeId!]?.likes ?? 0;
        const comments = statsMap[u.youtubeId!]?.comments ?? 0;
        const uploadedAt = (u.uploadedAt ?? u.createdAt).toString();
        const daysOld = Math.max(1, Math.round((now - new Date(uploadedAt).getTime()) / 86400000));
        return {
          youtubeId: u.youtubeId!,
          title: u.title,
          category: u.category,
          views,
          likes,
          comments,
          uploadedAt,
          engagementRate: views > 0 ? Math.round((likes / views) * 1000) / 10 : 0,
          viewsPerDay: Math.round(views / daysOld),
          daysOld,
          avgViewPercentage: retention[u.youtubeId!]?.avgViewPercentage,
          avgViewDurationSec: retention[u.youtubeId!]?.avgViewDurationSec,
        };
      });

      avgViews = performances.reduce((s, v) => s + v.views, 0) / performances.length;
      avgEngagement = performances.reduce((s, v) => s + v.engagementRate, 0) / performances.length;

      const catStats = performances.reduce<Record<string, { views: number[]; eng: number[] }>>((acc, v) => {
        if (!acc[v.category]) acc[v.category] = { views: [], eng: [] };
        acc[v.category].views.push(v.views);
        acc[v.category].eng.push(v.engagementRate);
        return acc;
      }, {});

      categoryAvg = Object.entries(catStats).map(([name, { views, eng }]) => ({
        name,
        avgViews: Math.round(views.reduce((a, b) => a + b, 0) / views.length),
        avgEngagement: Math.round((eng.reduce((a, b) => a + b, 0) / eng.length) * 10) / 10,
      })).sort((a, b) => b.avgViews - a.avgViews);
    }

    this.performances = performances;

    // 3. 업로드 시간대별 성과 분석
    const hourBuckets: Record<number, number[]> = {};
    for (const v of performances) {
      const h = new Date(v.uploadedAt).getHours();
      if (!hourBuckets[h]) hourBuckets[h] = [];
      hourBuckets[h].push(v.views);
    }
    const bestHour = Object.entries(hourBuckets).sort((a, b) => {
      const avgA = a[1].reduce((s, x) => s + x, 0) / a[1].length;
      const avgB = b[1].reduce((s, x) => s + x, 0) / b[1].length;
      return avgB - avgA;
    })[0];
    const bestPostingHour = bestHour
      ? `${bestHour[0]}시 (평균 ${Math.round(bestHour[1].reduce((s, x) => s + x, 0) / bestHour[1].length).toLocaleString()}회)`
      : '데이터 부족';

    // 4. 경쟁 채널 벤치마킹
    this.logger.log('경쟁 채널 쇼츠 검색 중...');
    const allCompetitors: CompetitorVideo[] = [];
    const competitorByCategory: Record<string, CompetitorVideo[]> = {};

    for (const [category, queries] of Object.entries(BENCHMARK_QUERIES)) {
      const catResults: CompetitorVideo[] = [];
      for (const query of queries.slice(0, 2)) {
        const results = await this.youtube.searchTopShorts(query, 5).catch(() => []);
        for (const r of results) {
          catResults.push({ title: r.title, views: r.views, channelTitle: r.channelTitle, category });
          allCompetitors.push({ title: r.title, views: r.views, channelTitle: r.channelTitle, category });
        }
        await new Promise((r) => setTimeout(r, 400));
      }
      competitorByCategory[category] = catResults.sort((a, b) => b.views - a.views).slice(0, 6);
    }

    const topCompetitors = [...allCompetitors].sort((a, b) => b.views - a.views).slice(0, 20);

    // 5. Claude 통합 분석
    const sorted = [...performances].sort((a, b) => b.viewsPerDay - a.viewsPerDay);

    const mySection = performances.length >= 2
      ? `## 내 채널 (${performances.length}개 영상)
평균 조회수: ${Math.round(avgViews).toLocaleString()}회 | 평균 좋아요율: ${Math.round(avgEngagement * 10) / 10}%
최고 업로드 시간: ${bestPostingHour}

일당조회수 TOP 7 (업로드 기간 정규화):
${sorted.slice(0, 7).map((v, i) =>
  `${i + 1}. [${v.category}] "${v.title}"
     조회수: ${v.views.toLocaleString()} | 일당: ${v.viewsPerDay.toLocaleString()}/일 | 좋아요율: ${v.engagementRate}% | ${v.daysOld}일 경과${v.avgViewPercentage != null ? ` | 시청유지율: ${v.avgViewPercentage}% (평균 ${v.avgViewDurationSec}초)` : ''}`
).join('\n')}

카테고리별 평균:
${categoryAvg.map((c) => `- ${c.name}: 조회수 ${c.avgViews.toLocaleString()}회, 좋아요율 ${c.avgEngagement}%`).join('\n')}`
      : '## 내 채널\n게시된 영상이 부족합니다. 경쟁 채널 중심으로 분석해주세요.';

    const compSection = Object.entries(competitorByCategory)
      .map(([cat, vids]) => {
        if (!vids.length) return null;
        return `[${cat}]\n${vids.slice(0, 4).map((v) =>
          `  - "${v.title}" (${v.channelTitle}) — ${v.views.toLocaleString()}회`
        ).join('\n')}`;
      })
      .filter(Boolean).join('\n\n');

    const prompt = `당신은 한국 유튜브 쇼츠 전략 컨설턴트입니다. 아래 데이터를 분석해 즉시 실행 가능한 콘텐츠 전략을 제시하세요.

${mySection}

## 경쟁 채널 벤치마킹 (카테고리별 조회수 상위 영상)
${compSection || '검색 결과 없음'}

**분석 요청:**
1. 내 채널에서 일당조회수·좋아요율 기준으로 어떤 카테고리/패턴이 잘 되는지
2. 경쟁 채널 상위 영상의 제목 공식 (숫자, 감탄사, 질문형, 키워드 등)
3. 즉시 제작 가능한 구체적인 영상 주제 5가지 (제목까지 완성해서 제시)
4. 다음 1주일 추천 콘텐츠 전략

JSON으로만 응답하세요:
{
  "titlePatterns": ["검증된 제목 패턴 4~5가지"],
  "contentRecommendations": ["데이터 기반 구체적 개선 전략 4~6가지"],
  "recommendedTopics": ["즉시 제작 가능한 완성된 제목 5개 (카테고리 prefix 포함, 예: '[웃긴썰] 퇴근길 지하철에서 생긴 일 실화임?? 결말 충격 😂 #Shorts')"],
  "promptHints": "콘텐츠 생성 AI에게 줄 핵심 지침 — 검증된 제목 공식과 구조 명시 (3~4문장)"
}`;

    const message = await this.client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 4000,  // 1500은 긴 한국어 JSON이 잘려 파싱 실패 → 빈 값 버그. 넉넉히 확보
      messages: [{ role: 'user', content: prompt }],
    });

    // Claude JSON 파싱 — 실패 시 조용히 빈 값으로 넘어가지 않고 로깅 (성장 피드백 루프 보호)
    const text = message.content[0].type === 'text' ? message.content[0].text : '';
    let json: Partial<ChannelInsight> = {};
    try {
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error('응답에 JSON 객체 없음');
      // 제어문자 제거 후 파싱
      const cleaned = jsonMatch[0].replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
      json = JSON.parse(cleaned);
    } catch (e) {
      this.logger.warn(
        `[분석] Claude JSON 파싱 실패 (stop_reason=${message.stop_reason}): ${e instanceof Error ? e.message : e} — 응답 앞부분: ${text.slice(0, 150)}`,
      );
    }

    const insight: ChannelInsight = {
      topCategories: categoryAvg,
      titlePatterns: json.titlePatterns ?? [],
      contentRecommendations: json.contentRecommendations ?? [],
      recommendedTopics: json.recommendedTopics ?? [],
      bestPostingHour,
      promptHints: json.promptHints ?? '',
      analyzedAt: new Date().toISOString(),
      videoCount: performances.length,
      avgViews: Math.round(avgViews),
      avgEngagement: Math.round(avgEngagement * 10) / 10,
      topVideos: sorted.slice(0, 5),
      topCompetitors,
      competitorByCategory,
    };

    this.insight = insight;
    this.logger.log(`분석 완료: 내 채널 ${performances.length}개, 경쟁 영상 ${allCompetitors.length}개`);
    return insight;
  }

  getInsight(): ChannelInsight | null { return this.insight; }
  getPerformances(): VideoPerformance[] { return this.performances; }
}
