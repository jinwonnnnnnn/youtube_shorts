import { Controller, Get, Delete, Param, Query, Redirect } from '@nestjs/common';
import { YoutubeService } from './youtube.service';

@Controller('youtube')
export class YoutubeController {
  constructor(private readonly youtubeService: YoutubeService) {}

  // GET /youtube/auth → YouTube OAuth 인증 URL로 리다이렉트
  @Get('auth')
  @Redirect()
  initiateAuth() {
    const url = this.youtubeService.getAuthUrl();
    return { url };
  }

  // GET /youtube/callback?code=... → refresh token 출력 (최초 1회)
  @Delete(':videoId')
  deleteVideo(@Param('videoId') videoId: string) {
    return this.youtubeService.deleteVideo(videoId);
  }

  @Get('callback')
  async handleCallback(@Query('code') code: string) {
    const refreshToken = await this.youtubeService.exchangeCodeForRefreshToken(code);
    return {
      message: '아래 refresh token을 .env의 YOUTUBE_REFRESH_TOKEN에 저장하세요.',
      refreshToken,
    };
  }
}
