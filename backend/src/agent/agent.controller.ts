import { Controller, Post, Get } from '@nestjs/common';
import { AgentService } from './agent.service';

@Controller('agent')
export class AgentController {
  constructor(private readonly agentService: AgentService) {}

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
}
