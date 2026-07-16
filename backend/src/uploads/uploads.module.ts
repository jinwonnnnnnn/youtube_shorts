import { Module } from '@nestjs/common';
import { UploadsService } from './uploads.service';
import { UploadsController } from './uploads.controller';
import { PrismaService } from '../prisma/prisma.service';

@Module({
  providers: [UploadsService, PrismaService],
  controllers: [UploadsController],
  exports: [UploadsService],
})
export class UploadsModule {}
