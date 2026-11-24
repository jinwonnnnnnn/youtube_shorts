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

// ─── 터진 날(hit) 분석 ───
// 11/23 실데이터: 조회수 96%가 Shorts 피드, 하루 조회수는 "그날 영상이 피드에서 터졌나"로 결정되는 스파이크형
// (1,000+ 아니면 두 자리). 앞뒤 평균 비교는 스파이크 직후를 하락으로 오판(10/04 1,802 → "10/05부터 하락")
// → "터진 날이 평소 간격보다 오래 안 나오는가"로 판단

export interface HitStats {
  threshold: number;        // 터진 날 기준 (일 조회수)
  hitDates: string[];       // 터진 날 목록
  lastHitDate: string | null;
  daysSinceHit: number;     // 마지막 터진 날 ~ 데이터 마지막 날
  typicalGap: number;       // 터진 날 사이 간격 중앙값 (일)
  maxGap: number;           // 과거 최장 간격 (일)
  recentHits: number;       // 최근 14일 터진 날 수
  prevHits: number;         // 그 이전 14일
  shortsShare: number;      // Shorts 피드 비중 (0~1)
  status: 'ok' | 'dry' | 'drought'; // dry: 평소 간격의 2배 초과, drought: 과거 최장 간격 초과
}

const dayDiff = (a: string, b: string) => Math.round((+new Date(b) - +new Date(a)) / 86400000);

export function analyzeHits(series: DailyPoint[], threshold = 500): HitStats | null {
  if (series.length < 14) return null;
  const hitDates = series.filter((p) => p.total >= threshold).map((p) => p.date);
  const last = series[series.length - 1].date;
  const gaps = hitDates.slice(1).map((d, i) => dayDiff(hitDates[i], d));
  const sorted = [...gaps].sort((a, b) => a - b);
  const typicalGap = sorted.length ? sorted[Math.floor(sorted.length / 2)] : series.length;
  const maxGap = sorted.length ? sorted[sorted.length - 1] : series.length;
  const lastHitDate = hitDates[hitDates.length - 1] ?? null;
  const daysSinceHit = lastHitDate ? dayDiff(lastHitDate, last) : series.length;
  const inRange = (from: number, to: number) => hitDates.filter((d) => { const k = dayDiff(d, last); return k >= from && k < to; }).length;
  const total = series.reduce((s, p) => s + p.total, 0);
  return {
    threshold,
    hitDates,
    lastHitDate,
    daysSinceHit,
    typicalGap,
    maxGap,
    recentHits: inRange(0, 14),
    prevHits: inRange(14, 28),
    shortsShare: total ? Math.round((series.reduce((s, p) => s + p.shorts, 0) / total) * 100) / 100 : 0,
    status: daysSinceHit > maxGap ? 'drought' : daysSinceHit > typicalGap * 2 ? 'dry' : 'ok',
  };
}
