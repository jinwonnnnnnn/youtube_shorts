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

// 비밀번호 대입 차단: 같은 IP가 maxFails번 틀리면 blockMs 동안 거부 (12/16 — 4자리 비밀번호 보완)
export class FailLimiter {
  private readonly fails = new Map<string, { n: number; until: number }>();
  private readonly maxFails: number;
  private readonly blockMs: number;
  constructor(maxFails = 5, blockMs = 15 * 60_000) {
    this.maxFails = maxFails;
    this.blockMs = blockMs;
  }
  blocked(ip: string, now = Date.now()): boolean {
    const f = this.fails.get(ip);
    return !!f && f.until > now;
  }
  fail(ip: string, now = Date.now()): void {
    const f = this.fails.get(ip) ?? { n: 0, until: 0 };
    if (f.until && f.until <= now) { f.n = 0; f.until = 0; }
    f.n += 1;
    if (f.n >= this.maxFails) f.until = now + this.blockMs;
    this.fails.set(ip, f);
  }
  ok(ip: string): void {
    this.fails.delete(ip);
  }
}
