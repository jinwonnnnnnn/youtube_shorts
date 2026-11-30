// 실행: pnpm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { overlaySvg, parseWorldStory, planSceneDurations } from './world-plan.ts';

test('장면 길이: 합이 전체 길이와 같고 장면당 최소 3초', () => {
  const d = planSceneDurations(27.5, 5);
  assert.equal(d.length, 5);
  assert.ok(Math.abs(d.reduce((a, b) => a + b, 0) - 27.5) < 0.01);
  assert.ok(d.every((x) => x >= 3));
  assert.equal(planSceneDurations(7, 5).length, 2); // 7초면 3초 장면 2개까지
  assert.deepEqual(planSceneDurations(0, 5), []);
});

test('Claude 응답 파싱: 앞뒤 잡문 무시, 장면 문자열/객체 둘 다 허용', () => {
  const s = parseWorldStory(`좋아요!\n{"title":"누에 실이 철보다 강한 이유","script":"${'가'.repeat(120)}","description":"d","tags":["누에","실크"],"scenes":[{"query":"silkworm"},"silk thread","weaving loom"],"fallbackQuery":"silk"}`);
  assert.equal(s.title, '누에 실이 철보다 강한 이유');
  assert.deepEqual(s.scenes.map((x) => x.query), ['silkworm', 'silk thread', 'weaving loom']);
  assert.equal(s.fallbackQuery, 'silk');
});

test('장면 부족·대본 부족이면 에러', () => {
  assert.throws(() => parseWorldStory('{"title":"t","script":"짧음","scenes":["a","b","c"]}'));
  assert.throws(() => parseWorldStory(`{"title":"t","script":"${'가'.repeat(120)}","scenes":["a"]}`));
});

test('오버레이 SVG: 특수문자 이스케이프 + 제목 2줄 제한', () => {
  const svg = overlaySvg({ title: '태양계를 반으로 자르면 이런 모습이 나옵니다 & 끝', caption: '<진짜>', progress: 0.5 });
  assert.ok(svg.includes('&lt;진짜&gt;'));
  assert.ok(!svg.includes('<진짜>'));
  assert.ok((svg.match(/font-size="78"/g) ?? []).length <= 2);
});
