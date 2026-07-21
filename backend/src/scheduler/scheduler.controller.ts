import { Controller, Post, Get, Param } from '@nestjs/common';
import { SchedulerService } from './scheduler.service';

@Controller('scheduler')
export class SchedulerController {
  constructor(private readonly schedulerService: SchedulerService) {}

  @Post('trigger')
  trigger() {
    return this.schedulerService.runPipeline();
  }

  @Post('retry/:id')
  retry(@Param('id') id: string) {
    return this.schedulerService.retryPipeline(id);
  }

  @Get('status')
  status() {
    return this.schedulerService.getStatus();
  }
}
