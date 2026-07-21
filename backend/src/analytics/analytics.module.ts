import { Module } from '@nestjs/common';
import { AnalyticsService } from './analytics.service';
import { AnalyticsController } from './analytics.controller';
import { YoutubeModule } from '../youtube/youtube.module';
import { UploadsModule } from '../uploads/uploads.module';

@Module({
  imports: [YoutubeModule, UploadsModule],
  providers: [AnalyticsService],
  controllers: [AnalyticsController],
  exports: [AnalyticsService],
})
export class AnalyticsModule {}
