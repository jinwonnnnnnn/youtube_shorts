import { Controller, Get, Param, Post } from '@nestjs/common';
import { WorldService } from './world.service';
import { WorldCandidatesService } from './world-candidates.service';

@Controller('world')
export class WorldController {
  constructor(private readonly world: WorldService, private readonly candidates: WorldCandidatesService) {}

  // POST /world/run — 2번 채널 영상 1개 즉시 제작·업로드 (커먼즈 자동)
  @Post('run')
  run() {
    return this.world.run();
  }

  // 해외 유튜브 후보 — 허락받으면 체크 → 제작·업로드
  @Get('candidates')
  list() {
    return this.candidates.list();
  }

  @Post('candidates/discover')
  discover() {
    return this.candidates.discover();
  }

  @Post('candidates/:id/permit')
  permit(@Param('id') id: string) {
    return this.candidates.permit(id);
  }

  @Post('candidates/:id/reject')
  reject(@Param('id') id: string) {
    return this.candidates.reject(id);
  }
}
