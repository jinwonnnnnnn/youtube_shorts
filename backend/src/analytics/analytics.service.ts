import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { CHANNELS, CHANNEL_IDS, type ChannelId } from '../channels';
import Anthropic from '@anthropic-ai/sdk';
import { YoutubeService } from '../youtube/youtube.service';
import { UploadsService } from '../uploads/uploads.service';
import { summarizeRetention, SHORT_SCRIPT_MAX_CHARS, type RetentionSummary } from './retention-summary';
import { detectRegression, isAlreadyApplied, revertedFactors, summarizeVariants, type CurrentSettings, type Regression, type VariantStats } from './experiments';
import * as https from 'https';
import { analyzeHits, toDailySeries, type HitStats, type DailyPoint } from './traffic';
import { CHANNEL_EVENTS, type ChannelEvent } from './events';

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
  scriptChars?: number;        // 대본 글자 수 — 길이↔유지율 분석용
  visualStyle?: string | null; // 실제 사용한 그림체 (업로드 기록)
  voice?: string | null;       // 실제 사용한 목소리 (업로드 기록)
}

export interface AgentProposal {
  title: string;   // 무엇을 바꿀지
  reason: string;  // 데이터 근거 (숫자)
  action: string;  // 실행 방법 (설정 명령·코드 변경 등)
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
  retentionInsights: string[];     // 유지율·대본 길이 데이터 기반 발견 (분석 페이지 표시)
  retentionSummary: RetentionSummary;
  variants: VariantStats[];        // 그림체·목소리 조합별 성과
  regression: (Regression & { fixApplied: string[] }) | null; // 최근 급락 감지 (원인 후보 + 이미 조치된 요인)
  proposals: AgentProposal[];      // 에이전트가 먼저 제안하는 개선안 (Discord로도 전송)
  dailySeries: DailyPoint[];       // 채널 일별 조회수 × 유입 경로 (최근 60일) — 차트용
  hits: HitStats | null; // 터진 날(일 조회수 500+) 간격·가뭄 상태 — 스파이크형 채널의 하락 판단
  events: ChannelEvent[];          // 운영 변경 이벤트 (차트 표시·하락 시점 대조)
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
  // 채널별 최신 분석 (main: 썰 채널 — 전체 분석·LLM 제안 / world: 해외 지식 — 통계·유입 경로만)
  private readonly insights = new Map<ChannelId, ChannelInsight>();
  private readonly performancesBy = new Map<ChannelId, VideoPerformance[]>();

  constructor(
    private readonly youtube: YoutubeService,
    private readonly uploads: UploadsService,
    private readonly config: ConfigService,
  ) {
    this.client = new Anthropic({ apiKey: config.getOrThrow('ANTHROPIC_API_KEY') });
  }

  async onModuleInit() {
    setTimeout(async () => {
      await this.analyze('main').catch(() => {});
      if (this.youtube.hasChannel('world')) await this.analyze('world').catch(() => {});
    }, 60_000);
  }

  // 매일 04:00 KST (19:00 UTC) — 후보 생성(05:00 KST)·업로드(17:00 KST) 전에 최신 개선안을 만들어 두기 위함
  @Cron('0 19 * * *', { timeZone: 'UTC' })
  async scheduledAnalyze() {
    const insight = await this.analyze().catch((e) => {
      this.logger.warn(`정기 분석 실패: ${e.message}`);
      return null;
    });
    if (insight) await this.reportToDiscord(insight).catch((e) => this.logger.warn(`분석 리포트 전송 실패: ${e.message}`));
    if (this.youtube.hasChannel('world')) await this.analyze('world').catch((e) => this.logger.warn(`[world] 정기 분석 실패: ${e.message}`));
  }

  // 매일 분석 후 에이전트가 먼저 제안 — 급락 경보 + 개선안 (사람이 먼저 알아채기 전에)
  async reportToDiscord(insight: ChannelInsight): Promise<void> {
    const webhookUrl = this.config.get<string>('DISCORD_WEBHOOK_URL');
    if (!webhookUrl) return;
    const r = insight.regression;
    const lines: string[] = [];
    if (r) {
      lines.push(`⚠️ **최근 조회수 급락** — 최근 ${r.recent.length}개 중앙값 ${r.recentMedian} vs 이전 ${r.baselineMedian} (${Math.round(r.ratio * 100)}%)`);
      if (r.changed.length) lines.push(`원인 후보: ${r.changed.join(' · ')}`);
      if (r.fixApplied.length) lines.push(`✅ 이미 조치됨: ${r.fixApplied.join(' · ')} — 새 영상 결과 대기 중`);
      lines.push('');
    }
    const h = insight.hits;
    if (h && h.status !== 'ok') {
      lines.push(`${h.status === 'drought' ? '🚨 **역대 최장 가뭄**' : '🌵 **터진 영상 없음**'} — 마지막 ${h.threshold}+ 조회수 날 ${h.lastHitDate ?? '없음'} (${h.daysSinceHit}일 전, 평소 간격 ${h.typicalGap}일 · 최장 ${h.maxGap}일)`);
      lines.push('');
    }
    if (insight.proposals.length) {
      lines.push('**에이전트 제안**');
      insight.proposals.slice(0, 4).forEach((p, i) => lines.push(`${i + 1}. **${p.title}**\n   근거: ${p.reason}\n   실행: \`${p.action}\``));
    }
    if (!lines.length) return;
    const payload = JSON.stringify({
      embeds: [{
        title: r ? (r.fixApplied.length ? '📉 급락 — 조치 적용됨, 결과 대기' : '📉 채널 분석: 조치 필요') : '📊 채널 분석: 오늘의 제안',
        description: lines.join('\n').slice(0, 3900),
        color: r ? (r.fixApplied.length ? 0xffaa33 : 0xff4444) : 0x7c5cff,
        footer: { text: '분석 페이지에서 상세 확인 · 승인하면 Claude Code에 "제안 N번 적용해"' },
      }],
    });
    await new Promise<void>((resolve) => {
      const u = new URL(webhookUrl);
      const req = https.request({ hostname: u.hostname, path: u.pathname + u.search, method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } },
        (res) => { res.resume(); res.on('end', () => resolve()); });
      req.setTimeout(10000, () => { req.destroy(); resolve(); });
      req.on('error', () => resolve());
      req.write(payload);
      req.end();
    });
    this.logger.log(`분석 리포트 Discord 전송 (급락 ${r ? 'O' : 'X'}, 제안 ${insight.proposals.length}개)`);
  }

  async analyze(channel: ChannelId = 'main'): Promise<ChannelInsight> {
    this.logger.log(`채널 성과 분석 시작 [${channel}]...`);

    // 1. DB → 게시된 영상 목록 (이 채널만)
    const uploads = await this.uploads.findAll({ take: 100, channel });
    const published = uploads.filter((u) => u.status === 'PUBLISHED' && u.youtubeId);

    // 2. YouTube 통계 수집
    let performances: VideoPerformance[] = [];
    let avgViews = 0;
    let avgEngagement = 0;
    let categoryAvg: { name: string; avgViews: number; avgEngagement: number }[] = [];

    if (published.length >= 2) {
      // 버그 수정(11/17): 예전엔 앞 30개만 조회 → 나머지 영상이 전부 0뷰로 집계됐음. videos.list 한도(50)씩 배치
      const videoIds = published.map((u) => u.youtubeId!);
      const statsMap: Record<string, { views: number; likes: number; comments: number }> = {};
      for (let i = 0; i < videoIds.length; i += 50) {
        Object.assign(statsMap, await this.youtube.getVideoStats(videoIds.slice(i, i + 50)).catch(() => ({})));
      }
      const retention = await this.youtube.getRetentionStats(videoIds, channel).catch(() => ({} as Record<string, { avgViewPercentage: number; avgViewDurationSec: number }>));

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
          scriptChars: u.script ? u.script.length : undefined,
          visualStyle: u.visualStyle,
          voice: u.voice,
        };
      });

      // 평균은 YouTube에 살아 있는 영상만 (삭제된 영상의 0뷰가 평균을 끌어내리던 왜곡 제거)
      const alive = performances.filter((v) => v.views > 0);
      const denom = Math.max(1, alive.length);
      avgViews = alive.reduce((s, v) => s + v.views, 0) / denom;
      avgEngagement = alive.reduce((s, v) => s + v.engagementRate, 0) / denom;

      const catStats = alive.reduce<Record<string, { views: number[]; eng: number[] }>>((acc, v) => {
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

    // 분석 페이지 표에는 YouTube에 살아 있는 영상만 (삭제·비공개 영상의 0뷰 행 제거)
    this.performancesBy.set(channel, performances.filter((v) => v.views > 0));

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

    // 2번 채널: 영상 수가 적은 초기 → 통계·유입 경로만 (경쟁 벤치마크·LLM 제안은 썰 채널 전용)
    if (channel !== 'main') {
      const live = performances.filter((v) => v.views > 0);
      const dailySeries = toDailySeries(await this.youtube.getChannelDailyBySource(60, channel));
      const insight: ChannelInsight = {
        topCategories: categoryAvg, titlePatterns: [], contentRecommendations: [], recommendedTopics: [], bestPostingHour,
        promptHints: '', retentionInsights: [], retentionSummary: summarizeRetention(live), variants: [], regression: null, proposals: [],
        dailySeries, hits: analyzeHits(dailySeries.slice(0, Math.max(0, dailySeries.length - 2))), events: [],
        analyzedAt: new Date().toISOString(), videoCount: live.length, avgViews: Math.round(avgViews),
        avgEngagement: Math.round(avgEngagement * 10) / 10,
        topVideos: [...live].sort((a, b) => b.viewsPerDay - a.viewsPerDay).slice(0, 5), topCompetitors: [], competitorByCategory: {},
      };
      this.insights.set(channel, insight);
      this.logger.log(`분석 완료 [${channel}]: 영상 ${live.length}개`);
      return insight;
    }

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
    // YouTube에서 사라진 영상(통계 0)은 순위·평균을 왜곡하므로 분석 대상에서 제외
    const live = performances.filter((v) => v.views > 0);
    const sorted = [...live].sort((a, b) => b.viewsPerDay - a.viewsPerDay);
    const retentionSummary = summarizeRetention(live);
    const variants = summarizeVariants(live);
    // 현재 운영 설정 — 기본값은 illustration.service.ts·tts.service.ts와 동일하게 유지
    const cfg = (k: string, d: string) => String(this.config.get(k) ?? d);
    const current: CurrentSettings = {
      visualStyle: cfg('ILLUSTRATION_STYLE', 'lineart-color-inv'),
      voice: cfg('TTS_PRIMARY', 'openai') === 'chirp'
        ? `chirp-${cfg('CHIRP_VOICE', 'ko-KR-Chirp3-HD-Aoede').split('-').pop()!.toLowerCase()}-${cfg('CHIRP_SPEED', '1.1')}`
        : `openai-${cfg('OPENAI_TTS_VOICE', 'alloy')}-${cfg('OPENAI_TTS_SPEED', '1.2')}`,
      secrets: {
        ILLUSTRATION_STYLE: cfg('ILLUSTRATION_STYLE', 'lineart-color-inv'),
        TTS_PRIMARY: cfg('TTS_PRIMARY', 'openai'),
        OPENAI_TTS_VOICE: cfg('OPENAI_TTS_VOICE', 'alloy'),
        OPENAI_TTS_SPEED: cfg('OPENAI_TTS_SPEED', '1.2'),
        CHIRP_VOICE: cfg('CHIRP_VOICE', 'ko-KR-Chirp3-HD-Aoede'),
        CHIRP_SPEED: cfg('CHIRP_SPEED', '1.1'),
      },
    };
    // 채널 일별 유입 경로 — Analytics 집계 지연(2~3일) 때문에 최근 2일은 하락 판정에서 제외
    const dailySeries = toDailySeries(await this.youtube.getChannelDailyBySource(60));
    const hits = analyzeHits(dailySeries.slice(0, Math.max(0, dailySeries.length - 2)));
    const trafficSection = hits
      ? `### 📈 채널 조회수 구조 (유입 경로 기준, 최근 60일)
- Shorts 피드 비중 ${Math.round(hits.shortsShare * 100)}% → 하루 조회수는 그날 영상이 피드 테스트를 통과해 "터졌나"로 결정되는 스파이크형 (평균 비교 무의미)
- 터진 날(일 ${hits.threshold}+): ${hits.hitDates.join(', ') || '없음'}
- 마지막 터진 날 ${hits.lastHitDate ?? '없음'} → ${hits.daysSinceHit}일째 없음 (평소 간격 ${hits.typicalGap}일, 과거 최장 ${hits.maxGap}일) → 상태: ${hits.status === 'ok' ? '정상 범위' : hits.status === 'dry' ? '평소보다 김' : '역대 최장 가뭄'}
- 최근 14일 터진 날 ${hits.recentHits}회 vs 이전 14일 ${hits.prevHits}회
- 운영 변경: ${CHANNEL_EVENTS.map((e) => `${e.date} ${e.label}`).join(', ')}
(과거에도 7~13일 가뭄 후 다시 터진 이력 있음 → 가뭄만으로 채널 페널티로 단정 금지. 피드 테스트 통과의 핵심인 첫 1~2초 훅·소재 반전 강도를 우선 검토)`
      : '';
    const reg = detectRegression(live);
    const regression = reg ? { ...reg, fixApplied: revertedFactors(reg, current) } : null;
    const variantSection = variants.length
      ? `### 그림체 / 목소리 조합별 성과 (업로드 1일 이상, 조회수 중앙값)
${variants.map((v) => `- ${v.key}: ${v.count}개, 중앙값 ${v.medianViews.toLocaleString()}회`).join('\n')}`
      : '';
    const regressionSection = regression
      ? `### ⚠️ 급락 감지
최근 ${regression.recent.length}개 중앙값 ${regression.recentMedian} vs 이전 ${regression.baselineMedian} (${Math.round(regression.ratio * 100)}%)
최근 영상: ${regression.recent.map((v) => `"${v.title}" ${v.views}회 [${v.visualStyle} / ${v.voice}]`).join(', ')}
달라진 요인(원인 후보): ${regression.changed.join(' · ') || '기록된 요인 변화 없음 → 소재·제목 문제 의심'}${regression.fixApplied.length ? `
✅ 이미 조치됨: ${regression.fixApplied.join(' · ')} → 새 영상 데이터 대기 중. 되돌리기 제안 금지, 대신 복귀 후 2~3편 결과를 보고 판단할 기준을 제안` : ''}`
      : '';
    const fmt = (v: VideoPerformance, i: number) =>
      `${i + 1}. "${v.title}"
     조회수 ${v.views.toLocaleString()} | 일당 ${v.viewsPerDay}/일 | 좋아요율 ${v.engagementRate}% | ${v.daysOld}일 경과` +
      (v.avgViewPercentage != null ? ` | 시청유지율 ${v.avgViewPercentage}% (평균 ${v.avgViewDurationSec}초)` : ' | 유지율 미집계') +
      (v.scriptChars ? ` | 대본 ${v.scriptChars}자` : '') +
      (v.visualStyle || v.voice ? ` | ${v.visualStyle ?? '?'} / ${v.voice ?? '?'}` : '');
    const b = (x: RetentionSummary['shortScripts']) =>
      x.count ? `${x.count}개 — 유지율 ${x.avgViewPercentage ?? '-'}%, 평균 시청 ${x.avgViewDurationSec ?? '-'}초, 평균 조회수 ${x.avgViews?.toLocaleString() ?? '-'}` : '데이터 없음';

    const mySection = live.length >= 2
      ? `## 내 채널 (${live.length}개 영상)
평균 조회수: ${Math.round(avgViews).toLocaleString()}회 | 평균 좋아요율: ${Math.round(avgEngagement * 10) / 10}%
최고 업로드 시간: ${bestPostingHour}

### 시청 유지율 요약 (YouTube Analytics, 측정 ${retentionSummary.measured}개)
- 전체 평균: 유지율 ${retentionSummary.avgViewPercentage ?? '-'}%, 평균 시청 ${retentionSummary.avgViewDurationSec ?? '-'}초
- 짧은 대본(≤${SHORT_SCRIPT_MAX_CHARS}자): ${b(retentionSummary.shortScripts)}
- 긴 대본(>${SHORT_SCRIPT_MAX_CHARS}자): ${b(retentionSummary.longScripts)}
(유지율 100% 초과 = 반복 재생. Shorts는 첫 1~2초 스와이프율이 확산을 좌우하나 API로는 제공 안 됨)

${variantSection}

${regressionSection}

${trafficSection}

### 운영 변경 이력
${CHANNEL_EVENTS.map((e) => `- ${e.date} ${e.label}`).join('\n')}

### 일당조회수 TOP 7
${sorted.slice(0, 7).map(fmt).join('\n')}

### 일당조회수 하위 5
${sorted.slice(-5).reverse().map(fmt).join('\n')}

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

## 현재 대본 규칙 (코드에 고정 — 이와 충돌하는 지침은 내지 말 것)
첫 문장 훅(금지 도입부: "나 오늘 ~ 봤는데" 등), 180~260자(25~40초), 상황→갈등→반전, 고정 아웃트로("공감되면 좋아요~") 금지, 제목에 "결말 충격"류 금지.
데이터가 규칙 변경을 강하게 지지하면 retentionInsights에 근거(숫자)와 함께 "규칙 변경 제안"으로 적을 것.

## 현재 적용 중인 설정 (이미 적용된 것은 제안하지 말 것)
- 그림체: ${this.config.get('ILLUSTRATION_STYLE', 'lineart-color-inv')} / 목소리: ${this.config.get('TTS_PRIMARY', 'openai') === 'chirp' ? `chirp ${this.config.get('CHIRP_VOICE', 'ko-KR-Chirp3-HD-Aoede')}` : `openai ${this.config.get('OPENAI_TTS_VOICE', 'alloy')} ${this.config.get('OPENAI_TTS_SPEED', '1.2')}배속`}
- 자동 업로드는 Funny Stories 1개/일, 매일 17:00 KST 고정 (이거누구잘못임?·유익한영상은 이미 자동 스케줄 제외)
- 대본 180~260자 규칙은 11/15부터 이미 적용 중, 제목 금지어("결말 충격"류)도 이미 적용 중 — 과거 영상의 패턴을 근거로 이미 있는 규칙을 다시 제안하지 말 것
(기본값은 illustration.service.ts·tts.service.ts와 동일하게 유지할 것)

## 바꿀 수 있는 설정 (제안의 action에 그대로 쓸 것)
- 그림체: \`fly secrets set ILLUSTRATION_STYLE=<cute|webtoon|photoreal|lineart-face|lineart-face-dark|lineart-color-dark|lineart-color-light> -a youtube-shorts-jw\`
- 목소리: \`fly secrets set TTS_PRIMARY=<openai|chirp>\`, \`OPENAI_TTS_VOICE=<coral|nova|…>\`, \`OPENAI_TTS_SPEED=<1.0~1.3>\`, \`CHIRP_VOICE=ko-KR-Chirp3-HD-<Aoede|Charon|…>\`
- 그 외(대본 규칙·소재 필터·업로드 횟수)는 코드 변경 → action에 "코드: …"로 적을 것

**분석 요청:**
0. 급락이 감지됐다면 원인을 가장 먼저 판단하고 (그림체·목소리를 되돌렸는데도 회복 안 됐다면 다른 원인 — 하락 시점·유입 경로·운영 변경 이력과 대조), 되돌릴지/유지할지 proposals 1번으로 제안. 한 번에 여러 요인을 바꾸지 말고 1개씩 실험하도록 제안
0-1. 시청 유지율·평균 시청 시간·대본 길이와 조회수의 관계 — 상위/하위 영상의 차이가 무엇인지 숫자로
1. 내 채널에서 일당조회수·좋아요율 기준으로 어떤 카테고리/패턴이 잘 되는지
2. 경쟁 채널 상위 영상의 제목 공식 (숫자, 감탄사, 질문형, 키워드 등)
3. 즉시 제작 가능한 구체적인 영상 주제 5가지 (제목까지 완성해서 제시)
4. 다음 1주일 추천 콘텐츠 전략

JSON으로만 응답하세요:
{
  "titlePatterns": ["검증된 제목 패턴 4~5가지"],
  "contentRecommendations": ["데이터 기반 구체적 개선 전략 4~6가지"],
  "recommendedTopics": ["즉시 제작 가능한 완성된 제목 5개 (카테고리 prefix 포함, 예: '[웃긴썰] 퇴근길 지하철에서 생긴 일 실화임?? 결말 충격 😂 #Shorts')"],
  "proposals": [{"title": "무엇을 바꿀지 (한 줄)", "reason": "데이터 근거 — 숫자 필수", "action": "위 설정 명령 또는 '코드: …'"}],
  "retentionInsights": ["유지율·대본 길이·시청 시간 데이터에서 찾은 발견 3~4가지 — 반드시 숫자 근거 포함"],
  "promptHints": "대본을 쓰는 AI에게 줄 핵심 지침 3~4문장 — 위 대본 규칙 안에서 훅·전개·펀치라인·제목을 어떻게 쓸지 데이터 근거로. 실제 썰을 각색하는 경우에도 적용 가능하게"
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
      retentionInsights: json.retentionInsights ?? [],
      retentionSummary,
      variants,
      regression,
      // LLM이 이미 적용된 설정을 재제안하는 경우가 확인됨(11/20) → 코드로 제거
      proposals: (Array.isArray(json.proposals) ? json.proposals : [])
        .filter((p) => p && typeof p.action === 'string' && !isAlreadyApplied(p.action, current))
        .slice(0, 5),
      dailySeries,
      hits,
      events: CHANNEL_EVENTS,
      analyzedAt: new Date().toISOString(),
      videoCount: live.length,
      avgViews: Math.round(avgViews),
      avgEngagement: Math.round(avgEngagement * 10) / 10,
      topVideos: sorted.slice(0, 5),
      topCompetitors,
      competitorByCategory,
    };

    this.insights.set('main', insight);
    this.logger.log(`분석 완료: 내 채널 ${performances.length}개, 경쟁 영상 ${allCompetitors.length}개`);
    return insight;
  }

  // ─── 목표 추적 (12/09 사용자 목표: 두 채널 모두 구독 10만 · 영상당 1만+) ───
  async goals() {
    const GOAL_SUBS = 100_000, GOAL_VIEWS = 10_000;
    const out = [];
    for (const ch of CHANNEL_IDS) {
      const stats = await this.youtube.getChannelStats(ch);
      if (!stats) continue;
      const growth = await this.youtube.getDailyGrowth(ch, 10);
      const last7 = growth.slice(-7);
      const perf = this.getPerformances(ch);
      const recent = [...perf].sort((a, b) => +new Date(b.uploadedAt) - +new Date(a.uploadedAt)).slice(0, 7);
      const best = [...perf].sort((a, b) => b.views - a.views)[0];
      out.push({
        channel: ch, name: CHANNELS[ch].name, ...stats,
        subsProgress: Math.round((stats.subscribers / GOAL_SUBS) * 10000) / 100,
        subs7d: last7.reduce((s2, d) => s2 + d.subs, 0),
        views7d: last7.reduce((s2, d) => s2 + d.views, 0),
        hits: perf.filter((v) => v.views >= GOAL_VIEWS).length,
        liveVideos: perf.length,
        recentMedian: recent.length ? [...recent].map((v) => v.views).sort((a, b) => a - b)[Math.floor(recent.length / 2)] : 0,
        best: best ? { title: best.title, views: best.views } : null,
        growth,
      });
    }
    return { goalSubs: GOAL_SUBS, goalViews: GOAL_VIEWS, channels: out, at: new Date().toISOString() };
  }

  // 매일 09:30 KST (= 00:30 UTC) 목표 리포트 → Discord
  @Cron('30 0 * * *', { timeZone: 'UTC' })
  async goalReport() {
    const webhookUrl = this.config.get<string>('DISCORD_WEBHOOK_URL');
    if (!webhookUrl) return;
    const g = await this.goals().catch(() => null);
    if (!g || !g.channels.length) return;
    const fmt = (n: number) => n.toLocaleString();
    const fields = g.channels.map((c) => ({
      name: `${c.name} — 구독 ${fmt(c.subscribers)} / 10만 (${c.subsProgress}%)`,
      value: [
        `최근 7일: 구독 ${c.subs7d >= 0 ? '+' : ''}${fmt(c.subs7d)} · 조회 ${fmt(c.views7d)}`,
        `1만+ 영상 ${c.hits}/${c.liveVideos} · 최근 7개 중앙값 ${fmt(c.recentMedian)}`,
        c.best ? `최고: ${c.best.title.slice(0, 30)} (${fmt(c.best.views)})` : '',
      ].filter(Boolean).join('\n'),
    }));
    const payload = JSON.stringify({ embeds: [{ title: '🎯 목표 리포트 — 구독 10만 · 영상당 1만+', color: 0xfca311, fields }] });
    await new Promise<void>((resolve) => {
      const u = new URL(webhookUrl);
      const req = https.request({ hostname: u.hostname, path: u.pathname + u.search, method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } },
        (res) => { res.resume(); res.on('end', () => resolve()); });
      req.setTimeout(10000, () => { req.destroy(); resolve(); });
      req.on('error', () => resolve());
      req.end(payload);
    });
  }

  getInsight(channel: ChannelId = 'main'): ChannelInsight | null { return this.insights.get(channel) ?? null; }
  getPerformances(channel: ChannelId = 'main'): VideoPerformance[] { return this.performancesBy.get(channel) ?? []; }
}
