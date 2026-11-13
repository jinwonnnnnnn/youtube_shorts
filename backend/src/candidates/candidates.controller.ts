import { Controller, Get, Post, Patch, Delete, Param, Query, Body } from '@nestjs/common';
import { CandidatesService } from './candidates.service';
import { CandidateStatus } from '@prisma/client';

@Controller('candidates')
export class CandidatesController {
  constructor(private readonly candidates: CandidatesService) {}

  // 목록 조회 (?status=PENDING 등)
  @Get()
  list(@Query('status') status?: CandidateStatus) {
    return this.candidates.list(status);
  }

  // 큐의 중복 후보(이미 업로드한 소재 / 큐 내 중복) 일괄 거절
  @Post('dedupe')
  dedupe() {
    return this.candidates.rejectQueuedDuplicates();
  }

  // 새 후보 N개 생성 (body: { topN? })
  @Post('generate')
  generate(@Body('topN') topN?: number) {
    return this.candidates.generate(topN ?? 7);
  }

  // 승인
  @Patch(':id/approve')
  approve(@Param('id') id: string) {
    return this.candidates.setStatus(id, 'APPROVED');
  }

  // 거절
  @Patch(':id/reject')
  reject(@Param('id') id: string) {
    return this.candidates.setStatus(id, 'REJECTED');
  }

  // 업로드 안 된 후보 전부 삭제
  @Delete()
  clear() {
    return this.candidates.clearPending();
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.candidates.delete(id);
  }
}
