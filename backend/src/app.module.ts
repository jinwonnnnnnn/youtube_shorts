import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AdminGuard } from './admin.guard';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { PrismaService } from './prisma/prisma.service';
import { HealthController } from './health.controller';
import { DbKeepaliveService } from './db-keepalive.service';
import { ContentModule } from './content/content.module';
import { TtsModule } from './tts/tts.module';
import { VideoModule } from './video/video.module';
import { YoutubeModule } from './youtube/youtube.module';
import { UploadsModule } from './uploads/uploads.module';
import { SchedulerModule } from './scheduler/scheduler.module';
import { AgentModule } from './agent/agent.module';
import { FootageModule } from './footage/footage.module';
import { AgentEventsModule } from './agent-events/agent-events.module';
import { TrendsModule } from './trends/trends.module';
import { ThumbnailModule } from './thumbnail/thumbnail.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { CommunityModule } from './community/community.module';
import { MusicModule } from './music/music.module';
import { CandidatesModule } from './candidates/candidates.module';
import { LabModule } from './lab/lab.module';
import { WorldModule } from './world/world.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    ContentModule,
    TtsModule,
    VideoModule,
    YoutubeModule,
    UploadsModule,
    SchedulerModule,
    AgentModule,
    FootageModule,
    AgentEventsModule,
    TrendsModule,
    ThumbnailModule,
    AnalyticsModule,
    CommunityModule,
    MusicModule,
    CandidatesModule,
    LabModule,
    WorldModule,
  ],
  controllers: [HealthController],
  providers: [PrismaService, DbKeepaliveService, { provide: APP_GUARD, useClass: AdminGuard }],
})
export class AppModule {}
