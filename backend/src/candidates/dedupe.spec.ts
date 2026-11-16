// 실행: pnpm test (node --test, Node 22+ 타입 스트리핑)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normUrl, textKey, titleSimilarity, isDuplicate, splitQueue,
  TITLE_SIM_THRESHOLD, type UsedContext,
} from './dedupe.ts';

const empty = (): UsedContext => ({ urls: new Set(), keys: new Set(), titles: [] });

test('normUrl: m./www. 접두어·끝 슬래시·대소문자 무시', () => {
  assert.equal(normUrl('https://m.blog.naver.com/a/1/'), normUrl('https://blog.naver.com/a/1'));
  assert.equal(normUrl('https://www.Story.hobbyspace.org/post/6074/x/'), 'story.hobbyspace.org/post/6074/x');
  assert.notEqual(normUrl('https://a.com/p?id=1'), normUrl('https://a.com/p?id=2'));
  assert.equal(normUrl(null), '');
});

test('textKey: 공백·문장부호·이모지 무시', () => {
  assert.equal(textKey('강호동이, 벌벌 떨던 사람! ㅋㅋ 🤣'), textKey('강호동이 벌벌떨던 사람 ㅋㅋ'));
});

// 실제 운영에서 나온 제목 쌍 (11/14~11/17)
const DUP_PAIRS: [string, string][] = [
  ['호떡 만들었는데 삼겹살 됐네 ㅋㅋ', '호떡 만들었는데 삼겹살이 됐다'],
  ['호떡 만들었는데 삼겹살 됐네 ㅋㅋ', '호떡 만들다 삼겹살 된 썰 ㅋㅋ'],
  ['카페 알바생이 아재에게 고백한 이유', '카페 알바생이 아재한테 명함 달라 한 이유'],
  ['혼자 밥 먹던 아이, 20년을 바꾼 선행', '혼자 밥 먹던 아이와 도서관 선생님의 20년'],
];
const DISTINCT_PAIRS: [string, string][] = [
  ['신입이 회의실에서 부장님한테 반말했는데 반전 ㅋㅋㅋ', '신입이 엘리베이터에서 과장님한테 한 말 결말이 ㅋㅋ'],
  ['교수님이 날 깨운 소리의 정체 ㅋㅋ', '강호동이 벌벌 떨던 사람의 정체'],
  ['교수님이 날 깨운 소리의 정체 ㅋㅋ', '교수님이 내 질문에 좋은 질문이라 했는데 반전'],
  ['카페 알바생이 아재한테 명함 달라 한 이유', '단골카페 아르바이트생이 반한 이유'],
  ['공항 발권 직원이 본 진상손님 레전드', '이름 한 글자 틀렸다고 비행기를 못 탄 손님'],
  ['4차원인 척하는 친구에게 던진 질문', '무당벌레는 자라서 무당 되냐고? ㅋㅋㅋ'],
];

test('titleSimilarity: 같은 썰은 임계 이상', () => {
  for (const [a, b] of DUP_PAIRS) {
    assert.ok(titleSimilarity(a, b) >= TITLE_SIM_THRESHOLD, `${a} | ${b} = ${titleSimilarity(a, b)}`);
  }
});

test('titleSimilarity: 다른 썰은 임계 미만 (오탐 방지)', () => {
  for (const [a, b] of DISTINCT_PAIRS) {
    assert.ok(titleSimilarity(a, b) < TITLE_SIM_THRESHOLD, `${a} | ${b} = ${titleSimilarity(a, b)}`);
  }
});

test('isDuplicate: 텍스트 썰은 URL로, 짤 모음 페이지는 URL로 막지 않음', () => {
  const ctx = empty();
  ctx.urls.add(normUrl('https://story.hobbyspace.org/post/9165/x/'));
  ctx.urls.add(normUrl('https://blog.naver.com/zzal/1'));
  assert.ok(isDuplicate({ source: '월드스토리뱅크', sourceUrl: 'https://story.hobbyspace.org/post/9165/x', title: '완전히 다른 제목' }, ctx));
  // 같은 블로그 짤 모음 페이지의 "다른 썰"은 통과해야 함
  assert.ok(!isDuplicate({ source: 'blog.naver.com', sourceUrl: 'https://blog.naver.com/zzal/1', title: '감자로 변한 채 회의 끝낸 사람' }, ctx));
});

test('isDuplicate: 본문 키·제목 유사도', () => {
  const ctx = empty();
  ctx.keys.add(textKey('어제 편의점에서 알바하는데 어떤 아저씨가 ATM 어디냐고 물어보시길래 저쪽이라고 했거든'));
  ctx.titles.push('호떡 만들다 삼겹살 된 썰 ㅋㅋ');
  assert.ok(isDuplicate({ storyText: '어제 편의점에서 알바하는데, 어떤 아저씨가 ATM 어디냐고 물어보시길래 저쪽이라고 했거든!!' }, ctx));
  assert.ok(isDuplicate({ title: '호떡 만들었는데 삼겹살 됐네 ㅋㅋ', source: 'blog.naver.com' }, ctx));
  assert.ok(!isDuplicate({ title: '공항 발권 직원이 본 진상손님 레전드', storyText: '전혀 다른 이야기 본문입니다 공항에서 생긴 일' }, ctx));
});

test('splitQueue: 큐 안 중복은 먼저 들어온 것만 유지, ctx 원본은 변경 안 함', () => {
  const ctx = empty();
  const queue = [
    { id: 1, source: '월드스토리뱅크', sourceUrl: 'https://story.hobbyspace.org/post/9165/a/', title: '펜팔로 시작한 국제결혼 5년차 성공기' },
    { id: 2, source: 'taklee.tistory.com', sourceUrl: 'https://taklee.tistory.com/20', title: '공항 발권 직원이 본 진상손님 레전드' },
    { id: 3, source: '월드스토리뱅크', sourceUrl: 'https://story.hobbyspace.org/post/9165/a', title: '펜팔에서 결혼까지, 한일 국제결혼 5년 성공기' },
  ];
  const { keep, dups } = splitQueue(queue, ctx);
  assert.deepEqual(keep.map((q) => q.id), [1, 2]);
  assert.deepEqual(dups.map((q) => q.id), [3]);
  assert.equal(ctx.urls.size, 0);
});
