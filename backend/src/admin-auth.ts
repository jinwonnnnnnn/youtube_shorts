// 관리자 인증 판단 — 순수 함수 (admin.guard.spec.ts)
import * as crypto from 'crypto';

export function isProtected(method: string, path: string): boolean {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method.toUpperCase())) return false;
  if (/^\/world\/c\/[^/]+\/(permit|reject)$/.test(path.split('?')[0])) return false;
  return true;
}

export function tokenMatches(given: unknown, expected: string): boolean {
  if (typeof given !== 'string' || !expected) return false;
  const a = Buffer.from(given), b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
