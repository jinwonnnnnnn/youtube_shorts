import { Module } from '@nestjs/common';
import { UploadsModule } from '../uploads/uploads.module';
import { YoutubeModule } from '../youtube/youtube.module';
import { TtsModule } from '../tts/tts.module';
import { MusicModule } from '../music/music.module';
import { VideoModule } from '../video/video.module';
import { ContentModule } from '../content/content.module';
import { WorldService } from './world.service';
import { WorldContentService } from './world-content.service';
import { WorldVideoService } from './world-video.service';
import { WorldController } from './world.controller';
import { WorldCandidatesService } from './world-candidates.service';
import { PrismaService } from '../prisma/prisma.service';

@Module({
  imports: [UploadsModule, YoutubeModule, TtsModule, MusicModule, VideoModule, ContentModule],
  providers: [WorldService, WorldContentService, WorldVideoService, WorldCandidatesService, PrismaService],
  controllers: [WorldController],
  exports: [WorldService],
})
export class WorldModule {}
