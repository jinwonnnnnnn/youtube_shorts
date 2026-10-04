import { Module } from '@nestjs/common';
import { VideoService } from './video.service';
import { ImageService } from './image.service';
import { FootageModule } from '../footage/footage.module';
import { IllustrationModule } from '../illustration/illustration.module';

@Module({
  imports: [FootageModule, IllustrationModule],
  providers: [VideoService, ImageService],
  exports: [VideoService],
})
export class VideoModule {}
