import { Module } from '@nestjs/common';
import { CandidatesService } from './candidates.service';
import { CandidatesController } from './candidates.controller';
import { PrismaService } from '../prisma/prisma.service';
import { ContentModule } from '../content/content.module';
import { CommunityModule } from '../community/community.module';

@Module({
  imports: [ContentModule, CommunityModule],
  controllers: [CandidatesController],
  providers: [CandidatesService, PrismaService],
  exports: [CandidatesService],
})
export class CandidatesModule {}
