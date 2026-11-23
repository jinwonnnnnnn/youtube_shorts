// 유입 경로별 일별 조회수 + 하락 시점 감지 — 순수 함수 (traffic.spec.ts로 단위 테스트)
// 11/20 파스텔 복귀 후에도 조회수 미회복 → "언제부터, 어느 경로에서" 줄었는지로 원인(채널 노출 vs 콘텐츠)을 가리기 위함

export type SourceGroup = 'shorts' | 'search' | 'channel' | 'other';

// YouTube Analytics insightTrafficSourceType → 대시보드 그룹
export function groupSource(type: string): SourceGroup {
  switch (type) {
    case 'SHORTS': return 'shorts';                 // Shorts 피드
    case 'YT_SEARCH': return 'search';              // YouTube 검색
    case 'YT_CHANNEL':
    case 'SUBSCRIBER':
    case 'NOTIFICATION': return 'channel';          // 채널 페이지·구독·알림
    default: return 'other';                        // 추천·외부·기타
  }
}

export interface DailyPoint {
  date: string;   // YYYY-MM-DD
  shorts: number;
  search: number;
  channel: number;
  other: number;
  total: number;
}

// rows: [day, insightTrafficSourceType, views]
export function toDailySeries(rows: [string, string, number][]): DailyPoint[] {
  const byDay = new Map<string, DailyPoint>();
  for (const [date, type, views] of rows) {
    if (!byDay.has(date)) byDay.set(date, { date, shorts: 0, search: 0, channel: 0, other: 0, total: 0 });
    const p = byDay.get(date)!;
    const v = Number(views) || 0;
    p[groupSource(type)] += v;
    p.total += v;
  }
  return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export interface ChangePoint {
  date: string;          // 하락이 시작된 날 (이 날부터 이후 구간)
  beforeAvg: number;     // 직전 window일 평균
  afterAvg: number;      // 이후 window일 평균
  ratio: number;         // after / before
  bySource: Record<SourceGroup, { before: number; after: number }>; // 어느 경로가 줄었는지
}

// 앞뒤 window일 평균 비율이 가장 낮은 날을 찾아, threshold 미만이면 하락 시점으로 보고
// (최근 데이터는 YouTube Analytics 집계 지연 2~3일 → 호출부에서 최근 며칠은 잘라서 넘길 것)
export function detectChangePoint(series: DailyPoint[], window = 5, threshold = 0.5): ChangePoint | null {
  if (series.length < window * 2) return null;
  const avg = (xs: DailyPoint[], k: keyof Omit<DailyPoint, 'date'>) => xs.reduce((s, p) => s + p[k], 0) / xs.length;
  let best: ChangePoint | null = null;
  for (let i = window; i <= series.length - window; i++) {
    const before = series.slice(i - window, i);
    const after = series.slice(i, i + window);
    const b = avg(before, 'total');
    if (b <= 0) continue;
    const a = avg(after, 'total');
    const ratio = a / b;
    if (!best || ratio < best.ratio) {
      const groups: SourceGroup[] = ['shorts', 'search', 'channel', 'other'];
      best = {
        date: series[i].date,
        beforeAvg: Math.round(b),
        afterAvg: Math.round(a),
        ratio: Math.round(ratio * 100) / 100,
        bySource: Object.fromEntries(groups.map((g) => [g, { before: Math.round(avg(before, g)), after: Math.round(avg(after, g)) }])) as ChangePoint['bySource'],
      };
    }
  }
  return best && best.ratio < threshold ? best : null;
}
