import { Controller, Get, Post, Query } from '@nestjs/common';
import { AnalyticsService } from './analytics.service';
import { toChannelId } from '../channels';

// ?channel=main|world (기본 main)
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get()
  getInsight(@Query('channel') channel?: string) {
    return this.analytics.getInsight(toChannelId(channel)) ?? { message: '아직 분석 데이터 없음. POST /analytics/analyze 실행 필요' };
  }

  // 목표 진행 (두 채널: 구독 10만 · 영상당 1만+)
  @Get('goals')
  goals() {
    return this.analytics.goals();
  }

  @Get('performance')
  getPerformance(@Query('channel') channel?: string) {
    return this.analytics.getPerformances(toChannelId(channel));
  }

  @Post('analyze')
  analyze(@Query('channel') channel?: string) {
    return this.analytics.analyze(toChannelId(channel));
  }
}
