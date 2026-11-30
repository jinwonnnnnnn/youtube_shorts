import { toChannelId } from '../channels';
import { Controller, Post, Get, Query } from '@nestjs/common';
import { AgentService } from './agent.service';
import { SchedulerService } from '../scheduler/scheduler.service';

@Controller('agent')
export class AgentController {
  constructor(
    private readonly agentService: AgentService,
    private readonly scheduler: SchedulerService,
  ) {}

  // POST /agent/analyze → 채널 종합 분석 실행 (2-3분 소요)
  @Post('analyze')
  analyze() {
    return this.agentService.runChannelAnalysis();
  }

  // GET /agent/schedule → 카테고리별 업로드 스케줄 확인
  @Get('schedule')
  schedule() {
    const { CATEGORIES } = require('../content/content.service');
    return CATEGORIES.map((c: { name: string; targetAge: string; uploadHour: number }) => ({
      category: c.name,
      targetAge: c.targetAge,
      uploadTime: `${c.uploadHour}:00 KST`,
    }));
  }

  // POST /agent/cleanup?minViews=100&keepPerCategory=3&minAgeDays=14&dryRun=true
  // dryRun=true면 삭제 대상만 보고 (실제 삭제 안 함)
  // 저조 영상 정리: 100뷰 미만 + 14일 이상 + 카테고리별 최소 3개 보존
  @Post('cleanup')
  cleanup(
    @Query('minViews') minViews = '100',
    @Query('keepPerCategory') keepPerCategory = '3',
    @Query('minAgeDays') minAgeDays = '14',
    @Query('dryRun') dryRun = 'false',
    @Query('channel') channel?: string,
  ) {
    return this.scheduler.cleanupLowPerformingVideos(
      parseInt(minViews),
      parseInt(keepPerCategory),
      parseInt(minAgeDays),
      /^(1|true)$/i.test(dryRun),
      toChannelId(channel),
    );
  }
}
