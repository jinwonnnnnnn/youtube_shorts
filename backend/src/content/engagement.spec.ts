// 실행: pnpm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanComment, fallbackComment } from './engagement.ts';

test('댓글 정리: 따옴표·접두어 제거, 첫 줄만, 너무 짧으면 null', () => {
  assert.equal(cleanComment('댓글: "부장님한테 이렇게 말할 수 있는 사람?"\n설명...'), '부장님한테 이렇게 말할 수 있는 사람?');
  assert.equal(cleanComment('짧음'), null);
  assert.ok(cleanComment('가'.repeat(200))!.length <= 120);
  assert.ok(fallbackComment('story').includes('👇'));
});
