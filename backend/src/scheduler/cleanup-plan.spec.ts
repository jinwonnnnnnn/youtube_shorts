// 실행: pnpm test (node --test, Node 22+ 타입 스트리핑)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planCleanup, type CleanupVideo } from './cleanup-plan.ts';

const NOW = new Date('2026-11-17T00:00:00Z').getTime();
const daysAgo = (d: number) => new Date(NOW - d * 86400000);
const v = (id: string, age: number, category = 'Funny Stories'): CleanupVideo =>
  ({ id, youtubeId: `yt-${id}`, title: id, category, uploadedAt: daysAgo(age) });
const opts = { minViews: 300, keepPerCategory: 0, minAgeDays: 14 };
const actionOf = (plan: ReturnType<typeof planCleanup>, id: string) => plan.find((p) => p.video.id === id)?.action;

test('통계가 통째로 비면 예외 — 전 영상 0뷰로 보고 전부 삭제하는 사고 방지', () => {
  assert.throws(() => planCleanup([v('a', 30), v('b', 30)], {}, opts, NOW), /정리 중단/);
});

test('통계 없는 영상은 절대 삭제하지 않음', () => {
  const plan = planCleanup([v('gone', 60), v('live', 60)], { 'yt-live': { views: 1000 } }, opts, NOW);
  assert.equal(actionOf(plan, 'gone'), 'skip-no-stats');
});

test('기본 규칙: 14일+ & 300뷰 미만만 삭제, 신규·성과 영상 보존', () => {
  const plan = planCleanup(
    [v('old-low', 20), v('old-high', 20), v('new-low', 3), v('edge', 14)],
    { 'yt-old-low': { views: 50 }, 'yt-old-high': { views: 1200 }, 'yt-new-low': { views: 5 }, 'yt-edge': { views: 299 } },
    opts, NOW,
  );
  assert.equal(actionOf(plan, 'old-low'), 'delete');
  assert.equal(actionOf(plan, 'old-high'), 'keep-performing');
  assert.equal(actionOf(plan, 'new-low'), 'skip-new');
  assert.equal(actionOf(plan, 'edge'), 'delete'); // 14일째 + 299뷰 → 경계값 삭제
});

test('minViews 300 = 정확히 300뷰는 보존', () => {
  const plan = planCleanup([v('x', 30)], { 'yt-x': { views: 300 } }, opts, NOW);
  assert.equal(actionOf(plan, 'x'), 'keep-performing');
});

test('keepPerCategory: 카테고리별 상위 N개는 저조해도 보존', () => {
  const plan = planCleanup(
    [v('a', 30), v('b', 30), v('c', 30, 'Other')],
    { 'yt-a': { views: 10 }, 'yt-b': { views: 20 }, 'yt-c': { views: 5 } },
    { ...opts, keepPerCategory: 1 }, NOW,
  );
  assert.equal(actionOf(plan, 'b'), 'keep-top'); // Funny Stories 1위
  assert.equal(actionOf(plan, 'a'), 'delete');
  assert.equal(actionOf(plan, 'c'), 'keep-top'); // Other 카테고리 1위
});

test('11/14 수동 일괄 삭제 조건 (minAgeDays 0) — 신규도 삭제 대상', () => {
  const plan = planCleanup([v('fresh', 1)], { 'yt-fresh': { views: 8 } }, { ...opts, minAgeDays: 0 }, NOW);
  assert.equal(actionOf(plan, 'fresh'), 'delete');
});
