import { Controller, Get, Post } from '@nestjs/common';
import { AnalyticsService } from './analytics.service';

@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get()
  getInsight() {
    return this.analytics.getInsight() ?? { message: '아직 분석 데이터 없음. POST /analytics/analyze 실행 필요' };
  }

  @Get('performance')
  getPerformance() {
    return this.analytics.getPerformances();
  }

  @Post('analyze')
  analyze() {
    return this.analytics.analyze();
  }
}
