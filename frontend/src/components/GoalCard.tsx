import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useChannelStore } from '../stores/channelStore';

// 목표 진행 (12/09 목표: 두 채널 모두 구독 10만 · 영상당 1만+) — 선택한 채널 기준
export function GoalCard() {
  const channel = useChannelStore((s) => s.channel);
  const { data, isLoading } = useQuery({ queryKey: ['goals'], queryFn: api.analytics.goals, refetchInterval: 10 * 60_000, staleTime: 5 * 60_000 });
  const c = data?.channels.find((x) => x.channel === channel);
  const fmt = (n: number) => n.toLocaleString();
  if (isLoading) return <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 text-sm text-zinc-500">목표 진행 불러오는 중…</div>;
  if (!c) return null;
  const pct = Math.min(100, c.subsProgress);
  const growth = c.growth.slice(-10);
  const maxV = Math.max(1, ...growth.map((g) => g.views));
  return (
    <section className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold text-zinc-100">🎯 목표: 구독 10만 · 영상당 1만+</h2>
        <span className="text-xs text-zinc-500">매일 09:30 Discord 리포트</span>
      </div>
      <div>
        <div className="flex items-baseline justify-between text-sm">
          <span className="text-white font-semibold">구독자 {fmt(c.subscribers)}<span className="text-zinc-500 font-normal"> / 100,000</span></span>
          <span className="text-zinc-400">{c.subsProgress}%</span>
        </div>
        <div className="mt-1.5 h-2 rounded-full bg-zinc-800 overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-amber-400" style={{ width: `${Math.max(pct, 0.5)}%` }} />
        </div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
        {[
          ['최근 7일 구독', `${c.subs7d >= 0 ? '+' : ''}${fmt(c.subs7d)}`],
          ['최근 7일 조회', fmt(c.views7d)],
          ['1만+ 영상', `${c.hits} / ${c.liveVideos}`],
          ['최근 7개 중앙값', fmt(c.recentMedian)],
        ].map(([k, v]) => (
          <div key={k} className="bg-zinc-950/60 border border-zinc-800 rounded-lg p-3">
            <p className="text-[11px] text-zinc-500">{k}</p>
            <p className="text-base font-semibold text-white">{v}</p>
          </div>
        ))}
      </div>
      {growth.length > 1 && (
        <div>
          <p className="text-[11px] text-zinc-500 mb-1">일별 조회 (최근 {growth.length}일, 집계 2~3일 지연)</p>
          <div className="flex items-end gap-1 h-16">
            {growth.map((g) => (
              <div key={g.day} className="flex-1 group relative">
                <div className="w-full rounded-t bg-blue-500/80" style={{ height: `${Math.max(2, (g.views / maxV) * 64)}px` }} />
                <span className="pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 hidden group-hover:block whitespace-nowrap text-[11px] bg-zinc-950 border border-zinc-700 rounded px-1.5 py-0.5 text-zinc-200">
                  {g.day.slice(5)} · {fmt(g.views)}회 · 구독 {g.subs >= 0 ? '+' : ''}{g.subs}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      {c.best && <p className="text-xs text-zinc-500">최고 영상: <span className="text-zinc-300">{c.best.title}</span> ({fmt(c.best.views)}회)</p>}
    </section>
  );
}
