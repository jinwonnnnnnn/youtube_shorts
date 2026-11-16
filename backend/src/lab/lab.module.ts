import { Module } from '@nestjs/common';
import { IllustrationModule } from '../illustration/illustration.module';
import { LabController } from './lab.controller';
import { LabService } from './lab.service';

@Module({
  imports: [IllustrationModule],
  controllers: [LabController],
  providers: [LabService],
})
export class LabModule {}
