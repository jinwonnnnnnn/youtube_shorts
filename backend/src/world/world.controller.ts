import { Controller, Post } from '@nestjs/common';
import { WorldService } from './world.service';

@Controller('world')
export class WorldController {
  constructor(private readonly world: WorldService) {}

  // POST /world/run — 2번 채널 영상 1개 즉시 제작·업로드 (수동 테스트용)
  @Post('run')
  run() {
    return this.world.run();
  }
}
