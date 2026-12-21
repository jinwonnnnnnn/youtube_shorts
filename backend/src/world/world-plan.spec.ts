// 실행: pnpm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseEnrich, placeFacts, blurBoxesFilter, mergeBoxes, parseCaptionBoxes, bestWindow, extractJson, overlaySvg, parseSceneScores, parseKeywords, parseTopicKeywords, parseWorldPick, pickTopics, WORLD_TOPICS } from './world-plan.ts';
import type { CommonsClip } from './commons.ts';

const clip = (title: string): CommonsClip => ({ title, pageUrl: 'p', url: 'u', thumbUrl: 't', description: '', artist: 'a', license: 'CC0', duration: 40, width: 1280, height: 720 });

test('검색어 파싱: 앞뒤 잡문 무시, 중복·비영문 제거', () => {
  assert.deepEqual(parseKeywords('후보입니다\n["geyser eruption", "geyser eruption", "누에", "glass blowing"]'), ['geyser eruption', 'glass blowing']);
});

test('선택 파싱: 번호로 후보 영상을 연결', () => {
  const cands = [clip('a.webm'), clip('Castle geyser.webm')];
  const s = parseWorldPick(`{"pick":1,"title":"땅에서 물기둥이 솟는 이유","script":"${'가'.repeat(120)}","description":"d","tags":["간헐천"]}`, cands);
  assert.equal(s.clip.title, 'Castle geyser.webm');
  assert.equal(s.title, '땅에서 물기둥이 솟는 이유');
});

test('부적합(-1)·범위 밖·대본 부족이면 에러', () => {
  const cands = [clip('a.webm')];
  assert.throws(() => parseWorldPick('{"pick":-1}', cands));
  assert.throws(() => parseWorldPick(`{"pick":3,"title":"t","script":"${'가'.repeat(120)}"}`, cands));
  assert.throws(() => parseWorldPick('{"pick":0,"title":"t","script":"짧음"}', cands));
});

test('오버레이 SVG: 특수문자 이스케이프 + 제목 2줄 제한', () => {
  const svg = overlaySvg({ title: '태양계를 반으로 자르면 이런 모습이 나옵니다 & 끝', caption: '<진짜>', progress: 0.5 });
  assert.ok(svg.includes('&lt;진짜&gt;'));
  assert.ok(!svg.includes('<진짜>'));
  assert.ok((svg.match(/font-size="78"/g) ?? []).length <= 2);
});

test('주제: 무작위로 n개, 중복 없음', () => {
  const a = pickTopics(3, () => 0.1).map((t) => t.name);
  const b = pickTopics(3, () => 0.9).map((t) => t.name);
  assert.equal(new Set(a).size, 3);
  assert.notDeepEqual(a, b);
  assert.equal(pickTopics(99).length, WORLD_TOPICS.length);
});

test('주제별 검색어: 주제를 번갈아 섞고 중복·비영문 제거', () => {
  const r = parseTopicKeywords('{"음식":["hand pulled noodles","cheese making"],"자연·동물":["bait ball","Hand Pulled Noodles","개미"]}', 10);
  assert.deepEqual(r.map((x) => x.q), ['hand pulled noodles', 'bait ball', 'cheese making']);
  assert.equal(r[1].topic, '자연·동물');
});

test('JSON 추출: 뒤에 덧붙인 설명·괄호 무시, 문자열 속 괄호 허용', () => {
  const t = '{"pick":0,"title":"오이란 {행렬}","script":"a \\"b\\" }"}\n\n참고: {이건 설명}';
  assert.equal(JSON.parse(extractJson(t, '{')).title, '오이란 {행렬}');
  assert.throws(() => extractJson('없음', '{'));
});

test('장면 점수 파싱 + 가장 움직임 많은 구간 선택', () => {
  const txt = 'frame:0 pts:0 pts_time:0\nlavfi.scene_score=0.000000\nframe:1 pts:1 pts_time:0.25\nlavfi.scene_score=0.5\n';
  assert.deepEqual(parseSceneScores(txt), [{ t: 0, s: 0 }, { t: 0.25, s: 0.5 }]);
  // 0~60초 중 40~50초에 움직임이 몰림 → 길이 10초 창은 40초 근처에서 시작
  const scores = Array.from({ length: 240 }, (_, i) => ({ t: i * 0.25, s: i * 0.25 >= 40 && i * 0.25 < 50 ? 0.3 : 0.01 }));
  assert.equal(bestWindow(scores, 60, 10), 40);
  assert.equal(bestWindow(scores, 8, 10), 0); // 원본이 더 짧으면 0
  assert.equal(bestWindow([], 60, 10), 0);
});

test('원본 자막 박스: 파싱·정리·합치기·필터', () => {
  const b = parseCaptionBoxes('{"boxes":[{"x":0.1,"y":0.7,"w":0.8,"h":0.08},{"x":0.12,"y":0.72,"w":0.75,"h":0.07},{"x":0,"y":0,"w":0.01,"h":0.01},{"x":0,"y":0,"w":1,"h":0.9}]} 끝');
  assert.equal(b.length, 2); // 너무 작은 것·화면 대부분 덮는 것 제외
  const m = mergeBoxes(b);
  assert.equal(m.length, 1);
  assert.ok(m[0].y < 0.7 && m[0].y + m[0].h > 0.79);
  assert.equal(parseCaptionBoxes('없음').length, 0);
  const f = blurBoxesFilter(m, 's2', 's2b');
  assert.ok(f.startsWith('[s2]split=2') && f.endsWith('[s2b]') && f.includes('boxblur'));
  assert.equal(blurBoxesFilter([], 'a', 'b'), '[a]null[b]');
});

test('재가공: 위치 배지·팩트 카드', () => {
  const svg = overlaySvg({ title: '제목', caption: '자막', progress: 0.5, place: '스코틀랜드', fact: '높이 35m, 배 2척을 한 번에' });
  assert.ok(svg.includes('스코틀랜드') && svg.includes('높이 35m'));
  const chunks = [{ start: 0, end: 3 }, { start: 3, end: 7 }, { start: 7, end: 12 }, { start: 12, end: 16 }, { start: 16, end: 20 }];
  const m = placeFacts(chunks, 20, ['A', 'B']);
  assert.equal(m.size, 2);
  assert.ok(!m.has(0));
  assert.deepEqual(parseEnrich('{"place":"스코틀랜드","facts":["a","b","c"]}'), { place: '스코틀랜드', facts: ['a', 'b'] });
  assert.deepEqual(parseEnrich('x'), { place: '', facts: [] });
});
