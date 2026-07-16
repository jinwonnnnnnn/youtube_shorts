import { Controller, Post, Get } from '@nestjs/common';
import { SchedulerService } from './scheduler.service';

@Controller('scheduler')
export class SchedulerController {
  constructor(private readonly schedulerService: SchedulerService) {}

  // POST /scheduler/trigger → 수동으로 파이프라인 즉시 실행
  @Post('trigger')
  trigger() {
    return this.schedulerService.runPipeline();
  }

  // GET /scheduler/status → 현재 실행 상태 확인
  @Get('status')
  status() {
    return this.schedulerService.getStatus();
  }
}
