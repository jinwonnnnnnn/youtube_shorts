// 실행: pnpm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isProtected, tokenMatches } from './admin-auth.ts';

test('변경 요청만 보호, 조회·Discord 서명 링크는 예외', () => {
  assert.equal(isProtected('GET', '/uploads'), false);
  assert.equal(isProtected('POST', '/scheduler/trigger'), true);
  assert.equal(isProtected('DELETE', '/youtube/abc?channel=main'), true);
  assert.equal(isProtected('PATCH', '/world/candidates/x'), true);
  assert.equal(isProtected('POST', '/world/c/abc123/permit?t=zz'), false);
  assert.equal(isProtected('POST', '/world/c/abc123/delete'), true);
});

test('토큰 비교', () => {
  assert.ok(tokenMatches('secret', 'secret'));
  assert.ok(!tokenMatches('secreT', 'secret'));
  assert.ok(!tokenMatches(undefined, 'secret'));
  assert.ok(!tokenMatches('x', ''));
});
