// 실행: pnpm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FailLimiter, isProtected, tokenMatches } from './admin-auth.ts';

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

test('대입 차단: 5번 틀리면 15분 차단, 성공하면 초기화', () => {
  const l = new FailLimiter(5, 1000);
  for (let i = 0; i < 4; i++) l.fail('1.1.1.1', 0);
  assert.ok(!l.blocked('1.1.1.1', 0));
  l.fail('1.1.1.1', 0);
  assert.ok(l.blocked('1.1.1.1', 500));
  assert.ok(!l.blocked('1.1.1.1', 1500)); // 시간 지나면 풀림
  assert.ok(!l.blocked('2.2.2.2', 500));  // 다른 IP는 영향 없음
  l.fail('3.3.3.3', 0); l.ok('3.3.3.3'); assert.ok(!l.blocked('3.3.3.3', 0));
});
