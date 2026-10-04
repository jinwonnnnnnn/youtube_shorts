import { Module } from '@nestjs/common';
import { IllustrationService } from './illustration.service';

@Module({
  providers: [IllustrationService],
  exports: [IllustrationService],
})
export class IllustrationModule {}
