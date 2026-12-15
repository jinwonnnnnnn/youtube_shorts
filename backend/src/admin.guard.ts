// 관리자 인증 (12/16 — 저장소 공개 전): 상태를 바꾸는 요청(POST·PUT·PATCH·DELETE)은 x-admin-token 헤더 필요
// - 조회(GET)는 공개 (영상 정보는 어차피 YouTube에 공개)
// - 예외: Discord "업로드 예약" 링크(/world/c/…)는 자체 HMAC 서명으로 보호
// - ADMIN_TOKEN 미설정이면 기존처럼 통과 + 경고 (설정 전 서비스 중단 방지)
import { CanActivate, ExecutionContext, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isProtected, tokenMatches } from './admin-auth';

@Injectable()
export class AdminGuard implements CanActivate {
  private readonly logger = new Logger(AdminGuard.name);
  private warned = false;
  constructor(private readonly config: ConfigService) {}

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<{ method: string; originalUrl?: string; url: string; headers: Record<string, unknown> }>();
    if (!isProtected(req.method, req.originalUrl ?? req.url)) return true;
    const expected = this.config.get<string>('ADMIN_TOKEN') ?? '';
    if (!expected) {
      if (!this.warned) { this.logger.warn('ADMIN_TOKEN 미설정 — 변경 API가 인증 없이 열려 있음'); this.warned = true; }
      return true;
    }
    if (tokenMatches(req.headers['x-admin-token'], expected)) return true;
    throw new UnauthorizedException('관리자 인증 필요 (x-admin-token)');
  }
}
