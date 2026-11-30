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
import { CommunityModule } from '../community/community.module';
import { MusicModule } from '../music/music.module';
import { CandidatesModule } from '../candidates/candidates.module';
import { WorldModule } from '../world/world.module';

@Module({
  imports: [ContentModule, TtsModule, VideoModule, YoutubeModule, UploadsModule, AgentEventsModule, TrendsModule, ThumbnailModule, AnalyticsModule, CommunityModule, MusicModule, CandidatesModule, WorldModule],
  providers: [SchedulerService],
  controllers: [SchedulerController],
  exports: [SchedulerService],
})
export class SchedulerModule {}
