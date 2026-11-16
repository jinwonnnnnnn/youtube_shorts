// 실행: pnpm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeRetention } from './retention-summary.ts';

test('유지율 없는 영상·조회수 0 영상은 제외', () => {
  const s = summarizeRetention([
    { views: 1000, viewsPerDay: 50, avgViewPercentage: 80, avgViewDurationSec: 40, scriptChars: 200 },
    { views: 900, viewsPerDay: 40 },                                  // 유지율 미수집
    { views: 0, viewsPerDay: 0, avgViewPercentage: 10, avgViewDurationSec: 2, scriptChars: 500 }, // 삭제/미집계
  ]);
  assert.equal(s.measured, 1);
  assert.equal(s.avgViewPercentage, 80);
  assert.equal(s.avgViewDurationSec, 40);
});

test('대본 길이 구간(≤260자 / >260자)별 평균', () => {
  const s = summarizeRetention([
    { views: 1200, viewsPerDay: 60, avgViewPercentage: 90, avgViewDurationSec: 30, scriptChars: 190 },
    { views: 800, viewsPerDay: 40, avgViewPercentage: 70, avgViewDurationSec: 26, scriptChars: 260 },  // 경계 = short
    { views: 1100, viewsPerDay: 20, avgViewPercentage: 60, avgViewDurationSec: 50, scriptChars: 520 },
  ]);
  assert.deepEqual(s.shortScripts, { count: 2, avgViewPercentage: 80, avgViewDurationSec: 28, avgViews: 1000 });
  assert.deepEqual(s.longScripts, { count: 1, avgViewPercentage: 60, avgViewDurationSec: 50, avgViews: 1100 });
});

test('데이터 없으면 null (0%로 오해하지 않게)', () => {
  const s = summarizeRetention([]);
  assert.equal(s.measured, 0);
  assert.equal(s.avgViewPercentage, null);
  assert.equal(s.shortScripts.count, 0);
  assert.equal(s.shortScripts.avgViewPercentage, null);
});
