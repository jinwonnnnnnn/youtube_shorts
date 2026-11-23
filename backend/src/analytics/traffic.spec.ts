// 실행: pnpm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectChangePoint, groupSource, toDailySeries, type DailyPoint } from './traffic.ts';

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

test('Shorts 피드만 급감한 하락 시점을 찾고 경로별로 구분', () => {
  const series: DailyPoint[] = days(14).map((date, i) => {
    const shorts = i < 7 ? 1000 : 60; // 8일째(11/08)부터 Shorts 피드 급감
    return { date, shorts, search: 30, channel: 10, other: 5, total: shorts + 45 };
  });
  const cp = detectChangePoint(series);
  assert.ok(cp);
  assert.equal(cp!.date, '2026-11-08');
  assert.ok(cp!.bySource.shorts.after < cp!.bySource.shorts.before * 0.2);
  assert.equal(cp!.bySource.search.after, cp!.bySource.search.before); // 검색은 그대로 → 피드 노출 문제
});

test('완만한 변동은 하락으로 보지 않음', () => {
  const series: DailyPoint[] = days(14).map((date, i) => ({ date, shorts: 900 + (i % 3) * 80, search: 30, channel: 10, other: 5, total: 945 + (i % 3) * 80 }));
  assert.equal(detectChangePoint(series), null);
});
