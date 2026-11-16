import { Controller, HttpException, HttpStatus, Post } from '@nestjs/common';
import { LabService } from './lab.service';

@Controller('lab')
export class LabController {
  constructor(private readonly lab: LabService) {}

  // POST /lab/style-samples — 그림체 5종 + 목소리 5종 비교 샘플 (base64). 10분에 1회
  @Post('style-samples')
  async styleSamples() {
    try {
      return await this.lab.styleSamples();
    } catch (e) {
      throw new HttpException(e instanceof Error ? e.message : String(e), HttpStatus.TOO_MANY_REQUESTS);
    }
  }
}
