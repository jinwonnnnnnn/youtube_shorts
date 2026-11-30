import { Body, Controller, Post } from '@nestjs/common';
import { WorldService } from './world.service';

@Controller('world')
export class WorldController {
  constructor(private readonly world: WorldService) {}

  // POST /world/run — 2번 채널 영상 1개 즉시 제작·업로드 (커먼즈 자동)
  @Post('run')
  run() {
    return this.world.run();
  }

  // POST /world/from-url {url, credit, note?, permission: true} — 원작자 허락을 받은 영상으로 제작·업로드
  @Post('from-url')
  fromUrl(@Body() body: { url: string; credit: string; note?: string; permission: boolean }) {
    return this.world.runFromUrl(body ?? ({} as any));
  }
}
