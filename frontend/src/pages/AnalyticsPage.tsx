import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';

function StatCard({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
      <p className="text-xs text-zinc-500 mb-1">{label}</p>
      <p className="text-2xl font-bold text-white">{value}</p>
    </div>
  );
}

export function AnalyticsPage() {
  const queryClient = useQueryClient();
  const [analyzing, setAnalyzing] = useState(false);

  const { data: insight, isLoading: insightLoading } = useQuery({
    queryKey: ['analytics', 'insight'],
    queryFn: () => api.analytics.insight(),
    refetchInterval: 5 * 60_000,
  });

  const { data: performances = [], isLoading: perfLoading } = useQuery({
    queryKey: ['analytics', 'performance'],
    queryFn: () => api.analytics.performance(),
    refetchInterval: 5 * 60_000,
  });

  const analyzeMut = useMutation({
    mutationFn: () => api.analytics.analyze(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['analytics'] });
      setAnalyzing(false);
    },
    onError: () => setAnalyzing(false),
  });

  const handleAnalyze = () => {
    setAnalyzing(true);
    analyzeMut.mutate();
  };

  const hasInsight = insight && 'videoCount' in insight;
  const sorted = [...performances].sort((a, b) => b.views - a.views);

  return (
    <div className="flex-1 overflow-auto bg-zinc-950 p-6">
      <div className="max-w-5xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-xl font-bold text-white mb-1">채널 성과 분석</h1>
            <p className="text-sm text-zinc-500">
              {hasInsight
                ? `마지막 분석: ${new Date(insight.analyzedAt).toLocaleString('ko-KR')}`
                : '아직 분석 데이터가 없습니다'}
            </p>
          </div>
          <button
            onClick={handleAnalyze}
            disabled={analyzing || analyzeMut.isPending}
            className="px-4 py-2 bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-sm rounded-lg transition-colors flex items-center gap-2"
          >
            {analyzing ? (
              <><span className="animate-spin">⟳</span> 분석 중...</>
            ) : (
              '🔍 지금 분석'
            )}
          </button>
        </div>

        {/* 요약 통계 */}
        {hasInsight && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
            <StatCard label="분석된 영상" value={`${insight.videoCount}개`} />
            <StatCard label="평균 조회수" value={insight.avgViews.toLocaleString()} />
            <StatCard label="최고 카테고리" value={insight.topCategories[0]?.name ?? '—'} />
            <StatCard label="카테고리 수" value={`${insight.topCategories.length}개`} />
          </div>
        )}

        <div className="grid md:grid-cols-2 gap-6 mb-6">
          {/* AI 인사이트 */}
          {hasInsight && (
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5">
              <h2 className="text-sm font-semibold text-violet-400 mb-3">📊 AI 분석 지침</h2>
              <p className="text-sm text-zinc-300 leading-relaxed mb-4">{insight.promptHints || '—'}</p>

              <h3 className="text-xs font-semibold text-zinc-500 mb-2 uppercase tracking-wide">제목 패턴</h3>
              <ul className="space-y-1 mb-4">
                {(insight.titlePatterns as string[]).map((p: string, i: number) => (
                  <li key={i} className="text-xs text-zinc-400 flex gap-2">
                    <span className="text-violet-500">•</span>{p}
                  </li>
                ))}
              </ul>

              <h3 className="text-xs font-semibold text-zinc-500 mb-2 uppercase tracking-wide">개선 제안</h3>
              <ul className="space-y-1">
                {(insight.contentRecommendations as string[]).map((r: string, i: number) => (
                  <li key={i} className="text-xs text-zinc-400 flex gap-2">
                    <span className="text-green-500">→</span>{r}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* 카테고리별 성과 */}
          {hasInsight && insight.topCategories.length > 0 && (
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5">
              <h2 className="text-sm font-semibold text-zinc-400 mb-3">카테고리별 평균 조회수</h2>
              <div className="space-y-3">
                {(insight.topCategories as { name: string; avgViews: number }[]).map((cat: { name: string; avgViews: number }, i: number) => {
                  const max = insight.topCategories[0]?.avgViews || 1;
                  const pct = Math.round((cat.avgViews / max) * 100);
                  return (
                    <div key={cat.name}>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-zinc-300">{cat.name}</span>
                        <span className="text-zinc-500">{cat.avgViews.toLocaleString()}회</span>
                      </div>
                      <div className="h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: i === 0 ? '#7c6fff' : '#3f3f46',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* 경쟁 채널 벤치마킹 */}
        {hasInsight && insight.topCompetitors && insight.topCompetitors.length > 0 && (
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 mb-6">
            <h2 className="text-sm font-semibold text-amber-400 mb-1">🏆 한국 쇼츠 시장 벤치마킹</h2>
            <p className="text-xs text-zinc-500 mb-3">조회수 상위 경쟁 영상 — 검증된 제목 공식과 주제를 참고해 콘텐츠 전략에 반영</p>
            <div className="space-y-2">
              {(insight.topCompetitors as { title: string; views: number; channelTitle: string; category: string }[])
                .slice(0, 10)
                .map((v: { title: string; views: number; channelTitle: string; category: string }, i: number) => (
                <div key={i} className="flex items-start gap-3 py-2 border-b border-zinc-800 last:border-0">
                  <span className="text-xs text-zinc-600 w-5 shrink-0 pt-0.5">{i + 1}</span>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-white line-clamp-1">{v.title}</p>
                    <p className="text-xs text-zinc-500 mt-0.5">{v.channelTitle} · {v.views.toLocaleString()}회</p>
                  </div>
                  <span className="text-xs text-zinc-600 bg-zinc-800 rounded px-1.5 py-0.5 shrink-0">{v.category}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 영상별 성과 테이블 */}
        {(perfLoading || insightLoading) ? (
          <div className="text-center text-zinc-600 text-sm py-8">로딩 중...</div>
        ) : sorted.length > 0 ? (
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden">
            <div className="px-5 py-3 border-b border-zinc-800">
              <h2 className="text-sm font-semibold text-zinc-300">영상별 성과 ({sorted.length}개)</h2>
            </div>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-800">
                  {['순위', '제목', '카테고리', '조회수', '좋아요', '댓글'].map((h) => (
                    <th key={h} className="px-4 py-2 text-left text-xs text-zinc-500">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800">
                {sorted.map((v, i) => (
                  <tr key={v.youtubeId} className={`hover:bg-zinc-800/50 transition-colors ${i < 3 ? 'bg-violet-950/10' : ''}`}>
                    <td className="px-4 py-3 text-xs text-zinc-500">
                      {i < 3 ? ['🥇', '🥈', '🥉'][i] : `${i + 1}`}
                    </td>
                    <td className="px-4 py-3 text-white max-w-xs">
                      <a
                        href={`https://www.youtube.com/shorts/${v.youtubeId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="line-clamp-1 hover:text-violet-400 transition-colors"
                      >
                        {v.title || '—'}
                      </a>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-xs text-zinc-400 bg-zinc-800 rounded px-2 py-0.5">{v.category}</span>
                    </td>
                    <td className="px-4 py-3 text-white font-medium text-xs">{v.views.toLocaleString()}</td>
                    <td className="px-4 py-3 text-zinc-400 text-xs">{v.likes.toLocaleString()}</td>
                    <td className="px-4 py-3 text-zinc-400 text-xs">{v.comments.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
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
