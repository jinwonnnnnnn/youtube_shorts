// 실행: pnpm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractJson, overlaySvg, parseKeywords, parseTopicKeywords, parseWorldPick, pickTopics, WORLD_TOPICS } from './world-plan.ts';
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
