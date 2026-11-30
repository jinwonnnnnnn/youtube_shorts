// 실행: pnpm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balanceLines, groupCaptionWords } from './caption-split.ts';

const ws = (s: string) => s.split(' ');

test('문장끼리 섞지 않음', () => {
  const g = groupCaptionWords(ws('지금 보시는 건 새떼입니다. 정말 신기하죠.'));
  assert.deepEqual(g.map((x) => x.join(' ')), ['지금 보시는 건 새떼입니다.', '정말 신기하죠.']);
});

test('긴 문장은 절 경계(~인데, 쉼표)에서 끊음', () => {
  const g = groupCaptionWords(ws('영국의 한 습지에서 해 질 무렵에 벌어지는 장관인데요 수천 마리가 하나처럼 움직입니다.'));
  assert.ok(g.length >= 2);
  assert.ok(g.every((x) => x.join(' ').length <= 26), g.map((x) => x.join(' ')).join(' | '));
  // 꾸미는 말 뒤에서 끊지 않음
  for (const part of g.slice(0, -1)) assert.ok(!/(벌어지는|질|해|한)$/.test(part[part.length - 1]), part.join(' '));
});

test('사용자 예시: "만드 / 는법"처럼 어절을 쪼개지 않음', () => {
  const g = groupCaptionWords(ws('김치찌개 만드는 법은 생각보다 간단한데요, 김치를 먼저 볶아주는 게 핵심입니다.'));
  const joined = g.map((x) => x.join(' '));
  assert.equal(joined.join(' '), '김치찌개 만드는 법은 생각보다 간단한데요, 김치를 먼저 볶아주는 게 핵심입니다.');
  assert.ok(joined[0].endsWith('간단한데요,'), joined.join(' | '));
});

test('줄바꿈: 꾸미는 말 뒤에서 끊지 않고 길이 균형', () => {
  const lines = balanceLines('영국의 한 습지에서 해 질 무렵에');
  assert.equal(lines.length, 2);
  assert.ok(!/(해|질|한)$/.test(lines[0]), lines.join(' / '));
  assert.deepEqual(balanceLines('짧은 자막'), ['짧은 자막']);
});

test('부정·의존명사는 붙여둠 ("이기지 / 못하고" 금지)', () => {
  const lines = balanceLines('데워진 물이 압력을 이기지 못하고,');
  assert.ok(!lines[0].endsWith('이기지'), lines.join(' / '));
});
