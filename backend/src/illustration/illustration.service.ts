import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as https from 'https';

// 모든 컷에 공통 적용해 스타일 일관성 유지 (레퍼런스 "고전 레전드 썰" 웹툰 스타일)
const STYLE_PREFIX =
  'korean webtoon manhwa style, clean 2D digital illustration, soft pastel colors, ' +
  'cute expressive cartoon characters, simple flat background, wholesome, ' +
  'no text, no speech bubbles, no watermark, no letters';

@Injectable()
export class IllustrationService {
  private readonly logger = new Logger(IllustrationService.name);
  private readonly apiKey: string | null;
  // gpt-image-1 기본 (OpenAI 신규 이미지 모델), 환경변수로 전환 가능
  private readonly model: string;
  private readonly quality: string;

  constructor(private readonly config: ConfigService) {
    this.apiKey = config.get('OPENAI_API_KEY') ?? null;
    this.model = config.get('OPENAI_IMAGE_MODEL', 'gpt-image-1');
    // gpt-image-1 비용/품질 균형 (low/medium/high) — 웹툰엔 medium 충분
    this.quality = config.get('OPENAI_IMAGE_QUALITY', 'medium');
  }

  get enabled(): boolean {
    return !!this.apiKey;
  }

  /**
   * 장면 설명(영어 프롬프트) → 세로 일러스트 PNG 생성.
   * 실패 시 throw — 호출부에서 다크 테마로 폴백.
   */
  async generate(scenePrompt: string, outPath: string): Promise<string> {
    if (!this.apiKey) throw new Error('OPENAI_API_KEY 미설정');

    const prompt = `${STYLE_PREFIX}. Scene: ${scenePrompt}`;
    const isGptImage = this.model.startsWith('gpt-image');

    const body: Record<string, unknown> = {
      model: this.model,
      prompt,
      n: 1,
      size: isGptImage ? '1024x1536' : '1024x1792', // 둘 다 세로(9:16 근사)
    };
    if (isGptImage) {
      body.quality = this.quality; // low/medium/high — 비용 조절
    } else {
      body.response_format = 'b64_json'; // dall-e 계열만 지원
    }

    const b64 = await this.callApi(body);
    fs.writeFileSync(outPath, Buffer.from(b64, 'base64'));
    this.logger.log(`일러스트 생성: ${outPath} (${this.model})`);
    return outPath;
  }

  private callApi(body: Record<string, unknown>): Promise<string> {
    const payload = JSON.stringify(body);
    return new Promise((resolve, reject) => {
      const req = https.request(
        {
          hostname: 'api.openai.com',
          path: '/v1/images/generations',
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${this.apiKey}`,
            'Content-Length': Buffer.byteLength(payload),
          },
          timeout: 120_000,
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (d: Buffer) => chunks.push(d));
          res.on('end', () => {
            const raw = Buffer.concat(chunks).toString();
            try {
              const json = JSON.parse(raw);
              if (res.statusCode !== 200) {
                return reject(new Error(`OpenAI ${res.statusCode}: ${json?.error?.message ?? raw.slice(0, 200)}`));
              }
              const b64 = json?.data?.[0]?.b64_json;
              if (!b64) return reject(new Error(`OpenAI 응답에 이미지 없음: ${raw.slice(0, 200)}`));
              resolve(b64);
            } catch (e) {
              reject(new Error(`OpenAI 응답 파싱 실패: ${raw.slice(0, 200)}`));
            }
          });
        },
      );
      req.on('timeout', () => { req.destroy(); reject(new Error('OpenAI 이미지 생성 타임아웃(120s)')); });
      req.on('error', reject);
      req.write(payload);
      req.end();
    });
  }
}
