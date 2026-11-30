import { Controller, Get, Delete, Param, Query, Redirect } from '@nestjs/common';
import { YoutubeService } from './youtube.service';
import { toChannelId } from '../channels';
import { UploadsService } from '../uploads/uploads.service';

@Controller('youtube')
export class YoutubeController {
  constructor(private readonly youtubeService: YoutubeService, private readonly uploads: UploadsService) {}

  // GET /youtube/auth → YouTube OAuth 인증 URL로 리다이렉트
  @Get('auth')
  @Redirect()
  initiateAuth() {
    const url = this.youtubeService.getAuthUrl();
    return { url };
  }

  // GET /youtube/callback?code=... → refresh token 출력 (최초 1회)
  @Delete(':videoId')
  // 단건 삭제 — YouTube 삭제(이미 없으면 무시) 후 DB 행도 DELETED로 (11/16 단건 삭제 후 PUBLISHED로 남던 문제)
  async deleteVideo(@Param('videoId') videoId: string, @Query('channel') channel?: string) {
    try {
      await this.youtubeService.deleteVideo(videoId, toChannelId(channel));
    } catch (e: any) {
      const code = e?.code ?? e?.response?.status;
      if (code !== 404) throw e;
    }
    const marked = await this.uploads.markDeletedByYoutubeId(videoId);
    return { success: true, marked };
  }

  @Get('callback')
  async handleCallback(@Query('code') code: string) {
    const refreshToken = await this.youtubeService.exchangeCodeForRefreshToken(code);
    return {
      message: '아래 refresh token을 저장하세요 — 1번 채널: YOUTUBE_REFRESH_TOKEN / 2번 채널: YOUTUBE_REFRESH_TOKEN_2 (덮어쓰기 주의)',
      refreshToken,
    };
  }
}
