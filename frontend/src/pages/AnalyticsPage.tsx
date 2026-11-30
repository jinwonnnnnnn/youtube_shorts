import { useState } from 'react';
import { ChannelBadge } from '../components/ChannelBadge';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useChannelStore } from '../stores/channelStore';
import { api } from '../lib/api';
import { DailyTrafficChart, VideoViewsChart, type DailyPoint, type ChannelEvent } from '../components/Charts';

type VideoPerf = {
  youtubeId: string;
  title: string;
  category: string;
  views: number;
  likes: number;
  comments: number;
  uploadedAt: string;
  engagementRate: number;
  viewsPerDay: number;
  daysOld: number;
  avgViewPercentage?: number;   // 시청 유지율(%) — 100% 초과 = 반복 재생
  avgViewDurationSec?: number;  // 평균 시청 시간(초)
  scriptChars?: number;         // 대본 글자 수
  visualStyle?: string | null;  // 실제 사용 그림체
  voice?: string | null;        // 실제 사용 목소리
};

type VariantStats = { key: string; visualStyle: string; voice: string; count: number; medianViews: number };
type Regression = {
  recentMedian: number;
  baselineMedian: number;
  ratio: number;
  recent: { title: string; views: number; visualStyle: string; voice: string }[];
  changed: string[];
  fixApplied?: string[];
};
type AgentProposal = { title: string; reason: string; action: string };
type HitStats = {
  threshold: number; hitDates: string[]; lastHitDate: string | null; daysSinceHit: number;
  typicalGap: number; maxGap: number; recentHits: number; prevHits: number; shortsShare: number;
  status: 'ok' | 'dry' | 'drought';
};

type BucketStats = {
  count: number;
  avgViewPercentage: number | null;
  avgViewDurationSec: number | null;
  avgViews: number | null;
};

type RetentionSummary = {
  measured: number;
  avgViewPercentage: number | null;
  avgViewDurationSec: number | null;
  shortScripts: BucketStats;
  longScripts: BucketStats;
};

type CompetitorVideo = {
  title: string;
  views: number;
  channelTitle: string;
  category: string;
};

type ChannelInsight = {
  videoCount: number;
  avgViews: number;
  avgEngagement: number;
  bestPostingHour: string;
  topCategories: { name: string; avgViews: number; avgEngagement: number }[];
  titlePatterns: string[];
  contentRecommendations: string[];
  recommendedTopics: string[];
  promptHints: string;
  retentionInsights?: string[];
  retentionSummary?: RetentionSummary;
  variants?: VariantStats[];
  regression?: Regression | null;
  proposals?: AgentProposal[];
  dailySeries?: DailyPoint[];
  hits?: HitStats | null;
  events?: ChannelEvent[];
  topCompetitors: CompetitorVideo[];
  competitorByCategory: Record<string, CompetitorVideo[]>;
  topVideos: VideoPerf[];
  analyzedAt: string;
};

function StatCard({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string | number;
  sub?: string;
  accent?: boolean;
}) {
  return (
    <div className={`bg-zinc-900 border ${accent ? 'border-violet-700/60' : 'border-zinc-800'} rounded-xl p-4`}>
      <p className="text-xs text-zinc-500 mb-1">{label}</p>
      <p className={`text-xl font-bold ${accent ? 'text-violet-300' : 'text-white'}`}>{value}</p>
      {sub && <p className="text-xs text-zinc-600 mt-0.5">{sub}</p>}
    </div>
  );
}

const CATEGORY_COLORS: Record<string, string> = {
  '웃긴썰': '#f59e0b',
  '이거누구잘못임?': '#ef4444',
  '유익한영상': '#22c55e',
};

function categoryColor(cat: string): string {
  return CATEGORY_COLORS[cat] ?? '#6366f1';
}

export function AnalyticsPage() {
  const queryClient = useQueryClient();
  const channel = useChannelStore((s) => s.channel);
  const [competitorTab, setCompetitorTab] = useState<string>('all');

  const { data: insight, isLoading: insightLoading } = useQuery<ChannelInsight | null>({
    queryKey: ['analytics', channel, 'insight'],
    queryFn: () => api.analytics.insight(channel),
    refetchInterval: 5 * 60_000,
    select: (d) => (d && 'videoCount' in d ? (d as ChannelInsight) : null),
  });

  const { data: performances = [], isLoading: perfLoading } = useQuery<VideoPerf[]>({
    queryKey: ['analytics', channel, 'performance'],
    queryFn: () => api.analytics.performance(channel),
    refetchInterval: 5 * 60_000,
  });

  const analyzeMut = useMutation({
    mutationFn: () => api.analytics.analyze(channel),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['analytics'] }),
  });

  const sortedPerf = [...performances].sort((a, b) => b.viewsPerDay - a.viewsPerDay);
  const avgViewsPerDay = performances.length
    ? performances.reduce((s, v) => s + v.viewsPerDay, 0) / performances.length
    : 0;

  // Competitor display
  const competitorTabs = ['all', ...(insight ? Object.keys(insight.competitorByCategory) : [])];
  const shownCompetitors: CompetitorVideo[] =
    insight
      ? competitorTab === 'all'
        ? insight.topCompetitors.slice(0, 15)
        : (insight.competitorByCategory[competitorTab] ?? [])
      : [];

  return (
    <div className="flex-1 overflow-auto bg-zinc-950 p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* 헤더 */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-white">채널 성과 분석<ChannelBadge /></h1>
            <p className="text-xs text-zinc-500 mt-0.5">
              {insight
                ? `마지막 분석: ${new Date(insight.analyzedAt).toLocaleString('ko-KR')}`
                : '아직 분석 데이터가 없습니다 — 아래 버튼으로 분석을 시작하세요'}
            </p>
          </div>
          <button
            onClick={() => analyzeMut.mutate()}
            disabled={analyzeMut.isPending}
            className="px-4 py-2 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-sm rounded-lg transition-colors flex items-center gap-2"
          >
            {analyzeMut.isPending ? (
              <><span className="animate-spin inline-block">⟳</span> 분석 중 (1~2분)...</>
            ) : (
              '🔍 지금 분석'
            )}
          </button>
        </div>

        {/* 요약 통계 */}
        {insight && (
          <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
            <StatCard label="분석 영상" value={`${insight.videoCount}개`} />
            <StatCard label="평균 조회수" value={insight.avgViews.toLocaleString()} />
            <StatCard label="평균 좋아요율" value={`${insight.avgEngagement}%`} accent />
            <StatCard
              label="평균 시청 유지율"
              value={insight.retentionSummary?.avgViewPercentage != null ? `${insight.retentionSummary.avgViewPercentage}%` : '—'}
              sub={insight.retentionSummary?.avgViewDurationSec != null
                ? `평균 ${insight.retentionSummary.avgViewDurationSec}초 · ${insight.retentionSummary.measured}개 측정`
                : '미집계'}
              accent
            />
            <StatCard
              label="최고 업로드 시간"
              value={insight.bestPostingHour.split('(')[0].trim()}
              sub={insight.bestPostingHour.match(/\((.+)\)/)?.[1]}
            />
            <StatCard
              label="최고 카테고리"
              value={insight.topCategories[0]?.name ?? '—'}
              sub={insight.topCategories[0] ? `${insight.topCategories[0].avgViews.toLocaleString()}회 평균` : undefined}
            />
          </div>
        )}

        {/* 📈 차트: 일별 조회수(유입 경로) + 영상별 조회수 — 운영 변경 이벤트 표시 */}
        {insight && (
          <div className="grid lg:grid-cols-2 gap-6">
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5">
              <h2 className="text-sm font-semibold text-zinc-200">📈 일별 조회수 · 유입 경로</h2>
              <p className="text-xs text-zinc-600 mb-3">최근 60일 · 번호 점선 = 운영 변경 · 가로 점선 = 터짐 기준 · 최근 2~3일은 집계 지연</p>
              <DailyTrafficChart data={insight.dailySeries ?? []} events={insight.events ?? []} hitThreshold={insight.hits?.threshold} />
              {insight.hits && (() => {
                const h = insight.hits;
                const tone = h.status === 'ok' ? 'bg-emerald-950/30 border-emerald-900/50' : h.status === 'dry' ? 'bg-amber-950/30 border-amber-900/50' : 'bg-red-950/30 border-red-900/50';
                const label = h.status === 'ok' ? '✅ 정상 범위' : h.status === 'dry' ? '🌵 평소보다 오래 안 터짐' : '🚨 역대 최장 가뭄';
                return (
                  <div className={`mt-3 text-xs border rounded-lg p-3 text-zinc-300 ${tone}`}>
                    <b>{label}</b> — 마지막으로 하루 {h.threshold.toLocaleString()}회 넘긴 날 {h.lastHitDate ?? '없음'} ({h.daysSinceHit}일 전)
                    <div className="mt-1.5 text-zinc-400 space-y-0.5">
                      <p>평소 터지는 간격 {h.typicalGap}일 · 과거 최장 {h.maxGap}일 · 최근 14일 {h.recentHits}번 (이전 14일 {h.prevHits}번)</p>
                      <p>조회수의 {Math.round(h.shortsShare * 100)}%가 Shorts 피드 — 그날 영상이 피드 테스트를 통과하느냐가 전부 (첫 1~2초 훅·소재)</p>
                    </div>
                  </div>
                );
              })()}
            </div>
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5">
              <h2 className="text-sm font-semibold text-zinc-200">📊 영상별 조회수</h2>
              <p className="text-xs text-zinc-600 mb-3">업로드일 순 · 막대에 마우스를 올리면 그림체·목소리·유지율</p>
              <VideoViewsChart
                events={insight.events ?? []}
                videos={[...performances]
                  .map((v) => ({ ...v, d: new Date(v.uploadedAt) }))
                  .filter((v) => !isNaN(+v.d))
                  .sort((a, b) => +a.d - +b.d)
                  .slice(-30)
                  .map((v) => ({
                    date: v.d.toISOString().slice(0, 10),
                    title: v.title,
                    views: v.views,
                    detail: [
                      v.visualStyle || v.voice ? `${v.visualStyle ?? '?'} / ${v.voice ?? '?'}` : null,
                      v.avgViewPercentage != null ? `유지율 ${v.avgViewPercentage}%` : null,
                    ].filter(Boolean).join(' · ') || undefined,
                  }))}
              />
            </div>
          </div>
        )}

        {/* 급락 경보 — 분석 에이전트가 먼저 감지 */}
        {insight?.regression && (
          <div className="bg-red-950/40 border border-red-700/60 rounded-xl p-5">
            <h2 className="text-sm font-semibold text-red-300 mb-2">📉 최근 조회수 급락 감지</h2>
            <p className="text-sm text-zinc-200">
              최근 {insight.regression.recent.length}개 중앙값 <b>{insight.regression.recentMedian.toLocaleString()}</b>회 vs 이전{' '}
              <b>{insight.regression.baselineMedian.toLocaleString()}</b>회 ({Math.round(insight.regression.ratio * 100)}%)
            </p>
            {insight.regression.changed.length > 0 && (
              <p className="text-xs text-red-200 mt-2">원인 후보: {insight.regression.changed.join(' · ')}</p>
            )}
            {insight.regression.fixApplied && insight.regression.fixApplied.length > 0 && (
              <p className="text-xs text-amber-300 mt-1">✅ 이미 조치됨: {insight.regression.fixApplied.join(' · ')} — 새 영상 결과 대기 중</p>
            )}
            <ul className="mt-2 space-y-0.5">
              {insight.regression.recent.map((v, i) => (
                <li key={i} className="text-xs text-zinc-400">
                  "{v.title}" {v.views.toLocaleString()}회 · {v.visualStyle} / {v.voice}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* 에이전트 제안 — 매일 04:00 분석 후 Discord로도 전송 */}
        {insight?.proposals && insight.proposals.length > 0 && (
          <div className="bg-zinc-900 border border-violet-700/50 rounded-xl p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-violet-300">🤖 에이전트 제안</h2>
              <p className="text-xs text-zinc-600">승인: Claude Code에 "제안 N번 적용해"</p>
            </div>
            <ol className="space-y-3">
              {insight.proposals.map((p, i) => (
                <li key={i} className="bg-zinc-800/50 rounded-lg p-3">
                  <p className="text-sm text-white font-medium">{i + 1}. {p.title}</p>
                  <p className="text-xs text-zinc-400 mt-1">근거: {p.reason}</p>
                  <code className="block text-xs text-violet-300 mt-1.5 break-all">{p.action}</code>
                </li>
              ))}
            </ol>
          </div>
        )}

        {/* 그림체·목소리 조합별 성과 */}
        {insight?.variants && insight.variants.length > 0 && (
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5">
            <h2 className="text-sm font-semibold text-zinc-300 mb-3">🧪 그림체 · 목소리 조합별 성과 <span className="text-xs text-zinc-600 font-normal">(업로드 1일+, 조회수 중앙값)</span></h2>
            <div className="space-y-2">
              {insight.variants.map((v) => {
                const max = Math.max(...insight.variants!.map((x) => x.medianViews), 1);
                return (
                  <div key={v.key}>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-zinc-300">{v.key} <span className="text-zinc-600">· {v.count}개</span></span>
                      <span className="text-zinc-200 font-semibold">{v.medianViews.toLocaleString()}회</span>
                    </div>
                    <div className="h-1.5 bg-zinc-800 rounded">
                      <div className="h-1.5 bg-violet-500 rounded" style={{ width: `${(v.medianViews / max) * 100}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 시청 유지율 인사이트 — 분석 에이전트가 유지율·대본 길이로 도출 */}
        {insight && (insight.retentionInsights?.length || insight.retentionSummary?.measured) ? (
          <div className="bg-zinc-900 border border-cyan-800/40 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-cyan-400">🎯 시청 유지율 인사이트</h2>
              <p className="text-xs text-zinc-600">100% 초과 = 반복 재생 · 스와이프율은 YouTube Studio에서만 확인 가능</p>
            </div>
            {insight.retentionSummary && insight.retentionSummary.measured > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {([
                  ['짧은 대본 (≤260자)', insight.retentionSummary.shortScripts],
                  ['긴 대본 (>260자)', insight.retentionSummary.longScripts],
                ] as const).map(([label, b]) => (
                  <div key={label} className="bg-zinc-800/50 rounded-lg p-3">
                    <p className="text-xs text-zinc-500 mb-1">{label} · {b.count}개</p>
                    {b.count > 0 ? (
                      <p className="text-sm text-zinc-200">
                        유지율 <span className="text-cyan-300 font-semibold">{b.avgViewPercentage ?? '—'}%</span>
                        {' · '}평균 {b.avgViewDurationSec ?? '—'}초
                        {' · '}조회수 {b.avgViews?.toLocaleString() ?? '—'}
                      </p>
                    ) : (
                      <p className="text-sm text-zinc-600">아직 데이터 없음</p>
                    )}
                  </div>
                ))}
              </div>
            )}
            {insight.retentionInsights && insight.retentionInsights.length > 0 && (
              <ul className="space-y-1.5">
                {insight.retentionInsights.map((r, i) => (
                  <li key={i} className="text-xs text-zinc-300 flex gap-2 leading-relaxed">
                    <span className="text-cyan-500 shrink-0">◆</span>{r}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}

        {/* 다음 콘텐츠 추천 */}
        {insight && insight.recommendedTopics.length > 0 && (
          <div className="bg-zinc-900 border border-amber-700/40 rounded-xl p-5">
            <h2 className="text-sm font-semibold text-amber-400 mb-3">💡 다음 콘텐츠 추천 (AI 제안)</h2>
            <div className="space-y-2">
              {insight.recommendedTopics.map((topic, i) => (
                <div key={i} className="flex items-start gap-3 p-2.5 bg-zinc-800/50 rounded-lg">
                  <span className="text-xs text-amber-500 font-bold w-5 shrink-0 pt-0.5">{i + 1}</span>
                  <p className="text-sm text-zinc-200 leading-relaxed">{topic}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="grid md:grid-cols-2 gap-6">
          {/* AI 분석 인사이트 */}
          {insight && (
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-4">
              <h2 className="text-sm font-semibold text-violet-400">📊 AI 전략 인사이트</h2>

              {insight.promptHints && (
                <div>
                  <h3 className="text-xs font-semibold text-zinc-500 uppercase tracking-wide mb-2">제작 반영 지침 (다음 대본·후보 선별에 자동 적용)</h3>
                  <p className="text-xs text-zinc-300 leading-relaxed bg-zinc-800/60 rounded-lg p-3">
                    {insight.promptHints}
                  </p>
                </div>
              )}

              <div>
                <h3 className="text-xs font-semibold text-zinc-500 uppercase tracking-wide mb-2">검증된 제목 패턴</h3>
                <ul className="space-y-1.5">
                  {insight.titlePatterns.map((p, i) => (
                    <li key={i} className="text-xs text-zinc-400 flex gap-2 leading-relaxed">
                      <span className="text-violet-500 shrink-0">▸</span>{p}
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-zinc-500 uppercase tracking-wide mb-2">개선 전략</h3>
                <ul className="space-y-1.5">
                  {insight.contentRecommendations.map((r, i) => (
                    <li key={i} className="text-xs text-zinc-400 flex gap-2 leading-relaxed">
                      <span className="text-green-500 shrink-0">→</span>{r}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {/* 카테고리별 성과 */}
          {insight && insight.topCategories.length > 0 && (
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5">
              <h2 className="text-sm font-semibold text-zinc-400 mb-4">카테고리별 성과</h2>
              <div className="space-y-4">
                {insight.topCategories.map((cat, i) => {
                  const maxViews = insight.topCategories[0]?.avgViews || 1;
                  const pct = Math.round((cat.avgViews / maxViews) * 100);
                  const color = categoryColor(cat.name);
                  return (
                    <div key={cat.name}>
                      <div className="flex justify-between text-xs mb-1.5">
                        <span className="text-zinc-300 font-medium">{cat.name}</span>
                        <div className="flex gap-3 text-zinc-500">
                          <span>{cat.avgViews.toLocaleString()}회</span>
                          <span className="text-green-400">♥ {cat.avgEngagement}%</span>
                        </div>
                      </div>
                      <div className="h-2 bg-zinc-800 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{ width: `${pct}%`, backgroundColor: color, opacity: i === 0 ? 1 : 0.55 }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* 경쟁 채널 벤치마킹 (카테고리 탭) */}
        {insight && insight.topCompetitors.length > 0 && (
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5">
            <div className="flex items-start justify-between mb-3">
              <div>
                <h2 className="text-sm font-semibold text-amber-400">🏆 경쟁 채널 벤치마킹</h2>
                <p className="text-xs text-zinc-600 mt-0.5">한국 쇼츠 시장 상위 영상 — 제목 공식 참고용</p>
              </div>
              <div className="flex gap-1.5 flex-wrap justify-end">
                {competitorTabs.map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setCompetitorTab(tab)}
                    className={`text-xs px-2.5 py-1 rounded-md transition-colors ${
                      competitorTab === tab
                        ? 'bg-amber-600 text-white'
                        : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'
                    }`}
                  >
                    {tab === 'all' ? '전체' : tab}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1">
              {shownCompetitors.map((v, i) => (
                <div key={i} className="flex items-start gap-3 py-2 border-b border-zinc-800/60 last:border-0">
                  <span className="text-xs text-zinc-600 w-5 shrink-0 pt-0.5">{i + 1}</span>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-zinc-200 line-clamp-1">{v.title}</p>
                    <p className="text-xs text-zinc-600 mt-0.5">{v.channelTitle}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs text-zinc-400 font-medium">{v.views.toLocaleString()}회</span>
                    {competitorTab === 'all' && (
                      <span
                        className="text-xs rounded px-1.5 py-0.5"
                        style={{ backgroundColor: `${categoryColor(v.category)}22`, color: categoryColor(v.category) }}
                      >
                        {v.category}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 영상별 성과 테이블 */}
        {(perfLoading || insightLoading) ? (
          <div className="text-center text-zinc-600 text-sm py-8">로딩 중...</div>
        ) : sortedPerf.length > 0 ? (
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3 border-b border-zinc-800 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-zinc-300">영상별 성과 ({sortedPerf.length}개)</h2>
              <p className="text-xs text-zinc-600">일당조회수 기준 정렬</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-zinc-800">
                    {['#', '제목', '카테고리', '조회수', '일당', '좋아요율', '유지율', '평균 시청', '대본', '그림체 / 목소리', '경과일'].map((h) => (
                      <th key={h} className="px-3 py-2 text-left text-xs text-zinc-500 whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60">
                  {sortedPerf.map((v, i) => {
                    const aboveAvg = v.viewsPerDay > avgViewsPerDay * 1.2;
                    const belowAvg = v.viewsPerDay < avgViewsPerDay * 0.5;
                    return (
                      <tr
                        key={v.youtubeId}
                        className={`hover:bg-zinc-800/40 transition-colors ${
                          i < 3 ? 'bg-violet-950/10' : ''
                        }`}
                      >
                        <td className="px-3 py-2.5 text-xs text-zinc-500 whitespace-nowrap">
                          {i < 3 ? ['🥇', '🥈', '🥉'][i] : i + 1}
                        </td>
                        <td className="px-3 py-2.5 max-w-[200px]">
                          <a
                            href={`https://www.youtube.com/shorts/${v.youtubeId}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs text-white hover:text-violet-400 transition-colors line-clamp-1"
                          >
                            {v.title || '—'}
                          </a>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span
                            className="text-xs rounded px-1.5 py-0.5"
                            style={{
                              backgroundColor: `${categoryColor(v.category)}20`,
                              color: categoryColor(v.category),
                            }}
                          >
                            {v.category}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-xs text-white font-medium whitespace-nowrap">
                          {v.views.toLocaleString()}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span
                            className={`text-xs font-semibold ${
                              aboveAvg ? 'text-green-400' : belowAvg ? 'text-red-400' : 'text-zinc-400'
                            }`}
                          >
                            {v.viewsPerDay.toLocaleString()}/일
                            {aboveAvg && ' ↑'}
                            {belowAvg && ' ↓'}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span className={`text-xs ${v.engagementRate >= 3 ? 'text-pink-400' : 'text-zinc-500'}`}>
                            {v.engagementRate}%
                          </span>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {v.avgViewPercentage != null ? (
                            <span
                              className={`text-xs font-semibold ${
                                v.avgViewPercentage >= 100 ? 'text-cyan-300' : v.avgViewPercentage >= 70 ? 'text-green-400' : v.avgViewPercentage < 50 ? 'text-red-400' : 'text-zinc-400'
                              }`}
                              title={v.avgViewPercentage >= 100 ? '100% 초과 = 반복 재생' : undefined}
                            >
                              {v.avgViewPercentage}%{v.avgViewPercentage >= 100 && ' 🔁'}
                            </span>
                          ) : (
                            <span className="text-xs text-zinc-700">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-xs text-zinc-400 whitespace-nowrap">
                          {v.avgViewDurationSec != null ? `${v.avgViewDurationSec}초` : '—'}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {v.scriptChars ? (
                            <span className={`text-xs ${v.scriptChars <= 260 ? 'text-zinc-400' : 'text-amber-500'}`}>
                              {v.scriptChars}자
                            </span>
                          ) : (
                            <span className="text-xs text-zinc-700">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-xs text-zinc-500 whitespace-nowrap">
                          {v.visualStyle || v.voice ? `${v.visualStyle ?? '?'} / ${v.voice ?? '?'}` : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-xs text-zinc-600 whitespace-nowrap">
                          {v.daysOld}일
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="text-center py-12">
            <p className="text-zinc-600 text-sm mb-2">아직 게시된 영상이 없거나 분석 전입니다.</p>
            <p className="text-zinc-700 text-xs">"지금 분석" 버튼을 눌러 채널 성과를 분석해보세요.</p>
          </div>
        )}
      </div>
    </div>
  );
}
