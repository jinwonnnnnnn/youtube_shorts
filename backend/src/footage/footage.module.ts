import { Module } from '@nestjs/common';
import { FootageService } from './footage.service';

@Module({
  providers: [FootageService],
  exports: [FootageService],
})
export class FootageModule {}
