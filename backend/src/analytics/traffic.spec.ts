// 실행: pnpm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeHits, groupSource, toDailySeries, type DailyPoint } from './traffic.ts';

const days = (n: number, start = 1) =>
  Array.from({ length: n }, (_, i) => `2026-11-${String(start + i).padStart(2, '0')}`);

test('유입 경로 그룹핑', () => {
  assert.equal(groupSource('SHORTS'), 'shorts');
  assert.equal(groupSource('YT_SEARCH'), 'search');
  assert.equal(groupSource('SUBSCRIBER'), 'channel');
  assert.equal(groupSource('RELATED_VIDEO'), 'other');
});

test('일별 시리즈: 같은 날 여러 경로 합산 + 날짜순', () => {
  const s = toDailySeries([
    ['2026-11-02', 'SHORTS', 100], ['2026-11-01', 'SHORTS', 300],
    ['2026-11-01', 'YT_SEARCH', 20], ['2026-11-01', 'RELATED_VIDEO', 5],
  ]);
  assert.deepEqual(s.map((p) => p.date), ['2026-11-01', '2026-11-02']);
  assert.deepEqual(s[0], { date: '2026-11-01', shorts: 300, search: 20, channel: 0, other: 5, total: 325 });
});

// 실제 운영 데이터 (10/23~11/21 일 합계, YouTube Analytics)
const REAL_TOTALS = [114, 273, 1254, 36, 1891, 1805, 640, 162, 101, 257, 123, 21, 164, 1347, 142, 15, 7, 90, 43, 61, 8, 1357, 183, 867, 1091, 81, 246, 125, 277, 15];
const realSeries = (): DailyPoint[] => REAL_TOTALS.map((total, i) => {
  const d = new Date(Date.UTC(2026, 9, 23 + i)).toISOString().slice(0, 10);
  return { date: d, shorts: Math.round(total * 0.96), search: total - Math.round(total * 0.96), channel: 0, other: 0, total };
});

test('실데이터: 터진 날·간격·최근 가뭄 상태', () => {
  const h = analyzeHits(realSeries())!;
  assert.deepEqual(h.hitDates, ['2026-10-25', '2026-10-27', '2026-10-28', '2026-10-29', '2026-11-05', '2026-11-13', '2026-11-15', '2026-11-16']);
  assert.equal(h.lastHitDate, '2026-11-16');
  assert.equal(h.daysSinceHit, 5);
  assert.equal(h.maxGap, 8); // 11/05 → 11/13
  assert.equal(h.status, 'dry'); // 5일 > 평소 간격(2일)×2, 과거 최장 8일 이내
  assert.ok(h.shortsShare > 0.9);
});

test('스파이크 직후를 하락으로 오판하지 않음 (10/04 1,802 → 10/05 20 같은 패턴)', () => {
  const series = realSeries().slice(0, 25); // 11/16 터진 날까지
  const h = analyzeHits(series)!;
  assert.equal(h.daysSinceHit, 0);
  assert.equal(h.status, 'ok');
});

test('과거 최장 간격을 넘기면 drought', () => {
  const s = realSeries();
  const tail = Array.from({ length: 6 }, (_, i) => ({ ...s[0], date: `2026-11-${22 + i}`, total: 20, shorts: 20, search: 0 }));
  assert.equal(analyzeHits([...s, ...tail])!.status, 'drought'); // 11/16 이후 11일 > 최장 8일
});
