import { useEffect, useRef, useState } from 'react';

// 대시보드 차트 (의존성 없는 SVG). 다크 대시보드 전용 — 팔레트는 dataviz 검증 통과 (dark, surface #18181b)
// 시리즈 색은 고정 순서로 엔티티에 붙음 (순위·개수에 따라 다시 칠하지 않음)
export const SERIES = {
  shorts: { label: 'Shorts 피드', color: '#3987e5' },
  search: { label: '검색', color: '#d95926' },
  channel: { label: '채널·구독', color: '#199e70' },
  other: { label: '추천·기타', color: '#c98500' },
} as const;
type SeriesKey = keyof typeof SERIES;
const SERIES_ORDER: SeriesKey[] = ['shorts', 'search', 'channel', 'other'];

const SURFACE = '#18181b';
const GRID = '#27272a';
const AXIS_TEXT = '#71717a';
const EVENT = '#a1a1aa';

export type DailyPoint = { date: string; shorts: number; search: number; channel: number; other: number; total: number };
export type ChannelEvent = { date: string; label: string };

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.floor(e.contentRect.width))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

const fmt = (n: number) => n.toLocaleString();
const mmdd = (d: string) => d.slice(5).replace('-', '/');
function niceMax(v: number) {
  if (v <= 0) return 10;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const m = v / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}

// 이벤트는 선 위에 번호만 (가까운 날짜끼리 라벨이 겹치므로), 설명은 차트 아래 목록
function EventMarker({ x, top, bottom, n, lift = 0 }: { x: number; top: number; bottom: number; n: number; lift?: number }) {
  const cy = top - 9 - lift;
  return (
    <g>
      <line x1={x} x2={x} y1={cy + 7} y2={bottom} stroke={EVENT} strokeWidth={1} strokeDasharray="3 3" />
      <circle cx={x} cy={cy} r={7} fill={SURFACE} stroke={EVENT} strokeWidth={1} />
      <text x={x} y={cy + 3.5} textAnchor="middle" fontSize={9} fontWeight={700} fill="#e4e4e7">{n}</text>
    </g>
  );
}

// 가까운 마커(16px 이내)는 번호를 위아래로 엇갈려 겹침 방지
function staggered(xs: (number | null)[]): number[] {
  let lastX = -Infinity, lastLift = 0;
  return xs.map((x) => {
    if (x == null) return 0;
    const lift = x - lastX < 16 ? (lastLift ? 0 : 15) : 0;
    lastX = x; lastLift = lift;
    return lift;
  });
}

function EventList({ events }: { events: ChannelEvent[] }) {
  if (!events.length) return null;
  return (
    <ol className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
      {events.map((e, i) => (
        <li key={e.date + e.label} className="text-xs text-zinc-500 flex items-center gap-1.5">
          <span className="inline-flex items-center justify-center w-4 h-4 rounded-full border border-zinc-500 text-[9px] font-bold text-zinc-200">{i + 1}</span>
          {e.date.slice(5).replace('-', '/')} {e.label}
        </li>
      ))}
    </ol>
  );
}

function Legend() {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 mb-2">
      {SERIES_ORDER.map((k) => (
        <span key={k} className="flex items-center gap-1.5 text-xs text-zinc-400">
          <span className="w-2.5 h-2.5 rounded-sm" style={{ background: SERIES[k].color }} />
          {SERIES[k].label}
        </span>
      ))}
    </div>
  );
}

// ── 일별 조회수 × 유입 경로: 누적 영역 + 운영 변경 이벤트 + 하락 시점 ──
export function DailyTrafficChart({ data, events, hitThreshold }: { data: DailyPoint[]; events: ChannelEvent[]; hitThreshold?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  if (data.length < 2) return <p className="text-xs text-zinc-600 py-6 text-center">유입 경로 데이터 없음 (YouTube Analytics 수집 대기)</p>;

  const H = 256, padL = 40, padR = 12, padT = 44, padB = 24;
  const iw = width - padL - padR, ih = H - padT - padB;
  const max = niceMax(Math.max(...data.map((d) => d.total)));
  const x = (i: number) => padL + (i / (data.length - 1)) * iw;
  const y = (v: number) => padT + ih - (v / max) * ih;
  const idxOf = (date: string) => data.findIndex((d) => d.date >= date);

  // 누적 레이어 (아래부터 SERIES_ORDER 순)
  const cum = data.map(() => 0);
  const layers = SERIES_ORDER.map((k) => {
    const lower = [...cum];
    data.forEach((d, i) => (cum[i] += d[k]));
    const upper = [...cum];
    const top = upper.map((v, i) => `${x(i)},${y(v)}`).join(' L');
    const bottom = lower.map((v, i) => `${x(i)},${y(v)}`).reverse().join(' L');
    return { k, d: `M${top} L${bottom} Z`, line: `M${top}` };
  });
  const ticks = [0, 0.5, 1].map((t) => t * max);
  const labelEvery = Math.ceil(data.length / Math.max(2, Math.floor(iw / 70)));
  const hp = hover != null ? data[hover] : null;

  return (
    <div ref={ref} className="relative">
      <Legend />
      <svg width={width} height={H} role="img" aria-label="일별 조회수 유입 경로별 누적 차트"
        onMouseMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const i = Math.round(((e.clientX - r.left - padL) / iw) * (data.length - 1));
          setHover(i >= 0 && i < data.length ? i : null);
        }}
        onMouseLeave={() => setHover(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={width - padR} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth={1} />
            <text x={padL - 6} y={y(t) + 4} textAnchor="end" fontSize={10} fill={AXIS_TEXT}>{fmt(t)}</text>
          </g>
        ))}
        {layers.map((l) => (
          <path key={l.k} d={l.d} fill={SERIES[l.k].color} fillOpacity={0.55} stroke={SURFACE} strokeWidth={2} strokeLinejoin="round" />
        ))}
        {/* 합계 라인 */}
        <path d={layers[layers.length - 1].line} fill="none" stroke="#e4e4e7" strokeWidth={2} strokeLinejoin="round" />
        {/* 운영 변경 이벤트 */}
        {(() => {
          const xs = events.map((e) => (idxOf(e.date) < 0 ? null : x(idxOf(e.date))));
          const lifts = staggered(xs);
          return events.map((e, n) => xs[n] == null ? null
            : <EventMarker key={e.date + e.label} x={xs[n]!} top={padT} bottom={padT + ih} n={n + 1} lift={lifts[n]} />);
        })()}
        {/* 터짐 기준선 (이 위로 올라간 날 = 영상이 피드에서 터진 날) */}
        {hitThreshold != null && hitThreshold < max && (
          <g>
            <line x1={padL} x2={width - padR} y1={y(hitThreshold)} y2={y(hitThreshold)} stroke="#a1a1aa" strokeWidth={1} strokeDasharray="4 4" />
            <text x={width - padR} y={y(hitThreshold) - 4} textAnchor="end" fontSize={10} fill={AXIS_TEXT}>터짐 기준 {fmt(hitThreshold)}</text>
          </g>
        )}
        {data.map((d, i) => (i % labelEvery === 0 || i === data.length - 1) && (
          <text key={d.date} x={x(i)} y={H - 6} textAnchor="middle" fontSize={10} fill={AXIS_TEXT}>{mmdd(d.date)}</text>
        ))}
        {hover != null && <line x1={x(hover)} x2={x(hover)} y1={padT} y2={padT + ih} stroke="#e4e4e7" strokeWidth={1} />}
      </svg>
      {hp && hover != null && (
        <div className="pointer-events-none absolute z-10 bg-zinc-950/95 border border-zinc-700 rounded-lg px-3 py-2 text-xs shadow-lg"
          style={{ left: Math.min(x(hover) + 12, width - 170), top: 40 }}>
          <p className="text-zinc-300 font-semibold mb-1">{hp.date} · 합계 {fmt(hp.total)}</p>
          {SERIES_ORDER.map((k) => (
            <p key={k} className="flex items-center gap-1.5 text-zinc-400">
              <span className="w-2 h-2 rounded-sm" style={{ background: SERIES[k].color }} />
              {SERIES[k].label} <span className="ml-auto pl-3 text-zinc-200">{fmt(hp[k])}</span>
            </p>
          ))}
          {events.filter((e) => e.date === hp.date).map((e) => <p key={e.label} className="text-zinc-500 mt-1">▸ {e.label}</p>)}
        </div>
      )}
      <EventList events={events} />
      <details className="mt-2">
        <summary className="text-xs text-zinc-600 cursor-pointer">표로 보기</summary>
        <div className="max-h-48 overflow-auto mt-2">
          <table className="w-full text-xs text-zinc-400">
            <thead><tr>{['날짜', ...SERIES_ORDER.map((k) => SERIES[k].label), '합계'].map((h) => <th key={h} className="text-left px-2 py-1 text-zinc-500">{h}</th>)}</tr></thead>
            <tbody>{[...data].reverse().map((d) => (
              <tr key={d.date}><td className="px-2 py-0.5">{d.date}</td>{SERIES_ORDER.map((k) => <td key={k} className="px-2">{fmt(d[k])}</td>)}<td className="px-2 text-zinc-200">{fmt(d.total)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

// ── 영상별 조회수 막대 (업로드일 순) + 운영 변경 이벤트 ──
export type VideoBar = { date: string; title: string; views: number; detail?: string };

export function VideoViewsChart({ videos, events }: { videos: VideoBar[]; events: ChannelEvent[] }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  if (!videos.length) return null;

  const H = 236, padL = 40, padR = 12, padT = 44, padB = 24;
  const iw = width - padL - padR, ih = H - padT - padB;
  const max = niceMax(Math.max(...videos.map((v) => v.views)));
  const slot = iw / videos.length;
  const bw = Math.max(4, Math.min(28, slot - 2)); // 막대 사이 2px 간격
  const y = (v: number) => padT + ih - (v / max) * ih;
  const cx = (i: number) => padL + slot * i + slot / 2;
  const evIdx = (date: string) => videos.findIndex((v) => v.date >= date);
  const labelEvery = Math.ceil(videos.length / Math.max(2, Math.floor(iw / 56)));
  const hv = hover != null ? videos[hover] : null;

  return (
    <div ref={ref} className="relative">
      <svg width={width} height={H} role="img" aria-label="영상별 조회수 막대 차트" onMouseLeave={() => setHover(null)}>
        {[0, 0.5, 1].map((t) => (
          <g key={t}>
            <line x1={padL} x2={width - padR} y1={y(t * max)} y2={y(t * max)} stroke={GRID} strokeWidth={1} />
            <text x={padL - 6} y={y(t * max) + 4} textAnchor="end" fontSize={10} fill={AXIS_TEXT}>{fmt(t * max)}</text>
          </g>
        ))}
        {(() => {
          const xs = events.map((e) => (evIdx(e.date) < 0 ? null : padL + slot * evIdx(e.date)));
          const lifts = staggered(xs);
          return events.map((e, n) => xs[n] == null ? null
            : <EventMarker key={e.date + e.label} x={xs[n]!} top={padT} bottom={padT + ih} n={n + 1} lift={lifts[n]} />);
        })()}
        {videos.map((v, i) => {
          const h = Math.max(1, padT + ih - y(v.views));
          const r = Math.min(4, bw / 2, h);
          const x0 = cx(i) - bw / 2, y0 = padT + ih - h;
          // 위쪽만 둥근 막대 (기준선에 붙은 쪽은 각짐)
          const d = `M${x0},${padT + ih} L${x0},${y0 + r} Q${x0},${y0} ${x0 + r},${y0} L${x0 + bw - r},${y0} Q${x0 + bw},${y0} ${x0 + bw},${y0 + r} L${x0 + bw},${padT + ih} Z`;
          return (
            <g key={v.date + v.title} onMouseEnter={() => setHover(i)}>
              <rect x={padL + slot * i} y={padT} width={slot} height={ih} fill="transparent" />
              <path d={d} fill={SERIES.shorts.color} opacity={hover == null || hover === i ? 1 : 0.45} />
            </g>
          );
        })}
        {videos.map((v, i) => (i % labelEvery === 0 || i === videos.length - 1) && (
          <text key={v.date + i} x={cx(i)} y={H - 6} textAnchor="middle" fontSize={10} fill={AXIS_TEXT}>{mmdd(v.date)}</text>
        ))}
      </svg>
      {hv && hover != null && (
        <div className="pointer-events-none absolute z-10 bg-zinc-950/95 border border-zinc-700 rounded-lg px-3 py-2 text-xs shadow-lg max-w-[240px]"
          style={{ left: Math.min(cx(hover) + 10, width - 250), top: 30 }}>
          <p className="text-zinc-200 font-semibold">{hv.title}</p>
          <p className="text-zinc-400 mt-0.5">{hv.date} · 조회수 <span className="text-zinc-100">{fmt(hv.views)}</span></p>
          {hv.detail && <p className="text-zinc-500 mt-0.5">{hv.detail}</p>}
        </div>
      )}
      <EventList events={events} />
    </div>
  );
}
