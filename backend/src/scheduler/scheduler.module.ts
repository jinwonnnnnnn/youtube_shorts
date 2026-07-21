import { Module } from '@nestjs/common';
import { SchedulerService } from './scheduler.service';
import { SchedulerController } from './scheduler.controller';
import { ContentModule } from '../content/content.module';
import { TtsModule } from '../tts/tts.module';
import { VideoModule } from '../video/video.module';
import { YoutubeModule } from '../youtube/youtube.module';
import { UploadsModule } from '../uploads/uploads.module';
import { AgentEventsModule } from '../agent-events/agent-events.module';
import { TrendsModule } from '../trends/trends.module';
import { ThumbnailModule } from '../thumbnail/thumbnail.module';
import { AnalyticsModule } from '../analytics/analytics.module';

@Module({
  imports: [ContentModule, TtsModule, VideoModule, YoutubeModule, UploadsModule, AgentEventsModule, TrendsModule, ThumbnailModule, AnalyticsModule],
  providers: [SchedulerService],
  controllers: [SchedulerController],
})
export class SchedulerModule {}
