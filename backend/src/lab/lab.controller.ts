import { Controller, HttpException, HttpStatus, Post, Query } from '@nestjs/common';
import { LabService } from './lab.service';

@Controller('lab')
export class LabController {
  constructor(private readonly lab: LabService) {}

  // POST /lab/style-samples — 그림체 5종 + 목소리 5종 비교 샘플 (base64). 10분에 1회
  @Post('style-samples')
  // ?styles=lineart-color-dark,lineart-color-light 로 특정 그림체만 생성 (목소리 생략)
  async styleSamples(@Query('styles') styles?: string) {
    try {
      const only = styles ? styles.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 4) : undefined;
      return await this.lab.styleSamples(only);
    } catch (e) {
      throw new HttpException(e instanceof Error ? e.message : String(e), HttpStatus.TOO_MANY_REQUESTS);
    }
  }
}
