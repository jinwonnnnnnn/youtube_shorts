import { Module } from '@nestjs/common';
import { VideoService } from './video.service';
import { ImageService } from './image.service';
import { FootageModule } from '../footage/footage.module';

@Module({
  imports: [FootageModule],
  providers: [VideoService, ImageService],
  exports: [VideoService],
})
export class VideoModule {}
