import { Module } from '@nestjs/common';
import { SchedulerService } from './scheduler.service';
import { SchedulerController } from './scheduler.controller';
import { ContentModule } from '../content/content.module';
import { TtsModule } from '../tts/tts.module';
import { VideoModule } from '../video/video.module';
import { YoutubeModule } from '../youtube/youtube.module';
import { UploadsModule } from '../uploads/uploads.module';
import { AgentEventsModule } from '../agent-events/agent-events.module';

@Module({
  imports: [ContentModule, TtsModule, VideoModule, YoutubeModule, UploadsModule, AgentEventsModule],
  providers: [SchedulerService],
  controllers: [SchedulerController],
})
export class SchedulerModule {}
