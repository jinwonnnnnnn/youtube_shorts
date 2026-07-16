import { Module } from '@nestjs/common';
import { VideoService } from './video.service';
import { ImageService } from './image.service';

@Module({
  providers: [VideoService, ImageService],
  exports: [VideoService],
})
export class VideoModule {}
