import { Module } from '@nestjs/common';
import { AgentService } from './agent.service';
import { AgentController } from './agent.controller';
import { UploadsModule } from '../uploads/uploads.module';
import { SchedulerModule } from '../scheduler/scheduler.module';

@Module({
  imports: [UploadsModule, SchedulerModule],
  providers: [AgentService],
  controllers: [AgentController],
})
export class AgentModule {}
