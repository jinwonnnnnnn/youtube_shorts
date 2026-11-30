import { Module } from '@nestjs/common';
import { UploadsModule } from '../uploads/uploads.module';
import { YoutubeModule } from '../youtube/youtube.module';
import { TtsModule } from '../tts/tts.module';
import { MusicModule } from '../music/music.module';
import { FootageModule } from '../footage/footage.module';
import { VideoModule } from '../video/video.module';
import { WorldService } from './world.service';
import { WorldContentService } from './world-content.service';
import { WorldVideoService } from './world-video.service';
import { WorldController } from './world.controller';

@Module({
  imports: [UploadsModule, YoutubeModule, TtsModule, MusicModule, FootageModule, VideoModule],
  providers: [WorldService, WorldContentService, WorldVideoService],
  controllers: [WorldController],
  exports: [WorldService],
})
export class WorldModule {}
