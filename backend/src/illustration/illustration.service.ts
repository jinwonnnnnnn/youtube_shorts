import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as https from 'https';
import { postProcess } from './postprocess';

// 모든 컷에 공통 적용해 스타일 일관성 유지
// 스타일 B — 동글동글 귀여운 (쇼츠 바이럴 1순위, 미후네 타카시 풍)
const STYLE_PREFIX =
  'cute simple rounded cartoon illustration, soft chubby rounded shapes, big heads, ' +
  'minimal flat design, warm pastel colors, adorable wholesome characters, ' +
  'thick clean outlines, simple soft background, friendly cozy mood, ' +
  'no text, no speech bubbles, no watermark, no letters';

// 그림체 프리셋 — 운영 기본은 ILLUSTRATION_STYLE(기본 lineart-face-dark). 전체 비교는 /lab/style-samples (11/17 "AI 티" 개선 실험)
export const STYLE_PRESETS: Record<string, string> = {
  cute: STYLE_PREFIX,
  webtoon:
    'Korean webtoon (manhwa) style digital illustration, clean confident line art, cel shading with soft gradients, ' +
    'realistic body proportions (not chibi), expressive faces with exaggerated reactions, dynamic camera angle, ' +
    'muted natural colors, detailed everyday Korean background, ' +
    'no text, no speech bubbles, no watermark, no letters',
  photoreal:
    'candid photo shot on a smartphone, natural available light, realistic Korean people with natural skin texture and imperfections, ' +
    'genuine exaggerated facial expression, close-up on the face, slight motion blur, subtle film grain, ' +
    'ordinary real-life location, not staged, not glossy, not airbrushed, ' +
    'no text, no watermark, no letters',
  // 사용자 레퍼런스(11/17): 흰 배경 + 검은 붓선 몇 개, 얼굴 이목구비 없음
  lineart:
    'minimal hand-drawn line art, a few loose black ink brush strokes on a plain white background, ' +
    'single line weight, slightly wobbly imperfect hand-drawn lines, faceless characters with no eyes, nose or mouth, ' +
    'no shading, no color, no fill, lots of white space, simple silhouette and clothing outlines only, ' +
    'no text, no speech bubbles, no watermark, no letters',
  // 같은 선화 + 최소 표정 (감정 전달용)
  'lineart-face':
    'minimal hand-drawn line art, a few loose black ink brush strokes on a plain white background, ' +
    'single line weight, slightly wobbly imperfect hand-drawn lines, ' +
    'extremely simple face: dot eyes and one short line for the mouth showing a clear exaggerated emotion, ' +
    'no shading, no color, no fill, lots of white space, ' +
    'no text, no speech bubbles, no watermark, no letters',
};
// 선화 + 색 (11/18 사용자 요청: 지금 선화에 색 입히기). 색이 있으면 반전 불가 → 배경을 프롬프트로 직접 지정
const LINEART_COLOR_BASE =
  'minimal hand-drawn illustration, loose confident brush line art with slightly imperfect wobbly lines, ' +
  'flat simple color fills in a small soft muted palette (2-4 colors), no gradients, no glossy shading, ' +
  'extremely simple face: dot eyes and one short line for the mouth showing a clear exaggerated emotion, ' +
  'realistic body proportions (not chibi), lots of negative space, ' +
  'no text, no speech bubbles, no watermark, no letters';
STYLE_PRESETS['lineart-color-dark'] =
  `${LINEART_COLOR_BASE}, light gray lines on a plain very dark charcoal gray background (not pure black)`;
STYLE_PRESETS['lineart-color-light'] =
  `${LINEART_COLOR_BASE}, dark charcoal lines on a plain warm off-white paper background (not pure white)`;

// 검정 배경 흰 선 + 색 (11/23 사용자 요청) — 흰 배경 색 선화를 생성 → 무채색(배경·선)만 반전, 색은 유지 (postprocess.remapColorDark)
STYLE_PRESETS['lineart-color-inv'] =
  'minimal hand-drawn line art, loose black ink brush strokes on a plain pure white background, ' +
  'single line weight, slightly wobbly imperfect hand-drawn lines, ' +
  'extremely simple face: dot eyes and one short line for the mouth showing a clear exaggerated emotion, ' +
  'every character is fully color-filled: skin filled with a clear warm peach tone, hair and clothing filled with 2-3 soft but clearly saturated colors, ' +
  'nothing on the characters is left white or gray, ' +
  'only the background stays pure white with no fill, no shading, no gradients, lots of white space, ' +
  'no text, no speech bubbles, no watermark, no letters';

// 검정 배경 + 흰 선 — 흰 배경 선화를 생성한 뒤 색 반전 (postprocess.ts, AI에 검정 배경을 직접 시키면 회색이 섞임)
STYLE_PRESETS['lineart-face-dark'] = STYLE_PRESETS['lineart-face'];

@Injectable()
export class IllustrationService {
  private readonly logger = new Logger(IllustrationService.name);
  private readonly apiKey: string | null;
  // gpt-image-2 기본 — 12/03 gpt-image-1.5 퇴역("does not exist")으로 일러스트 전부 실패 → 다크 테마 폴백됨. 환경변수로 전환 가능
  private readonly model: string;
  private readonly quality: string;
  // 운영 그림체 — 11/25 색 선화(lineart-color-inv) 전면 채택 (사용자 결정). 이전: 11/20 파스텔(cute) 복귀: 선화 3연속 급락(78·249·45뷰 vs 파스텔 922~1,356). 실험은 ILLUSTRATION_STYLE로 되돌리기: fly secrets set ILLUSTRATION_STYLE=cute
  private readonly defaultStyle: string;

  constructor(private readonly config: ConfigService) {
    this.apiKey = config.get('OPENAI_API_KEY') ?? null;
    this.model = config.get('OPENAI_IMAGE_MODEL', 'gpt-image-2');
    // gpt-image-1 비용/품질 균형 (low/medium/high) — 웹툰엔 medium 충분
    this.quality = config.get('OPENAI_IMAGE_QUALITY', 'medium');
    const style = config.get<string>('ILLUSTRATION_STYLE', 'lineart-color-inv');
    this.defaultStyle = STYLE_PRESETS[style] ? style : 'lineart-color-inv';
  }

  get currentStyle(): string {
    return this.defaultStyle;
  }

  // 1요인 실험: N일에 1번 실험 그림체 (기본 꺼짐 — 11/25 색 선화 전면 채택으로 중지. 켜기: ILLUSTRATION_EXPERIMENT_EVERY=3 + ILLUSTRATION_EXPERIMENT_STYLE)
  // 날짜(KST) 기준이라 재시작해도 일정. 끄기: fly secrets set ILLUSTRATION_EXPERIMENT_EVERY=0
  pickStyle(now = new Date()): string {
    const style = this.config.get<string>('ILLUSTRATION_EXPERIMENT_STYLE', 'lineart-color-inv');
    const every = Number(this.config.get<string>('ILLUSTRATION_EXPERIMENT_EVERY', '0'));
    if (!every || !STYLE_PRESETS[style]) return this.defaultStyle;
    const kstDay = Math.floor((now.getTime() + 9 * 3600_000) / 86400_000);
    return kstDay % every === 0 ? style : this.defaultStyle;
  }

  get enabled(): boolean {
    return !!this.apiKey;
  }

  /**
   * 장면 설명(영어 프롬프트) → 세로 일러스트 PNG 생성.
   * 실패 시 throw — 호출부에서 다크 테마로 폴백.
   */
  async generate(scenePrompt: string, outPath: string, style?: string): Promise<string> {
    if (!this.apiKey) throw new Error('OPENAI_API_KEY 미설정');

    const prompt = `${STYLE_PRESETS[style ?? this.defaultStyle] ?? STYLE_PREFIX}. Scene: ${scenePrompt}`;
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

    // 429(분당 이미지 제한) 시 대기 후 재시도 — tier-1은 분당 5장 제한
    let b64 = '';
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        b64 = await this.callApi(body);
        break;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        const is429 = msg.includes('429') || msg.toLowerCase().includes('rate limit');
        // 12/11 OpenAI 500("server had an error")로 다크 테마 폴백 → 일시 서버 오류·타임아웃도 재시도
        const transient = /OpenAI 5\d\d|server had an error|타임아웃|ECONNRESET|socket hang up/i.test(msg);
        if ((!is429 && !transient) || attempt === 3) throw e;
        const waitMatch = msg.match(/try again in (\d+(?:\.\d+)?)s/i);
        const waitMs = is429 ? (waitMatch ? parseFloat(waitMatch[1]) : 15) * 1000 + 1500 : 5000 * (attempt + 1);
        this.logger.warn(`일러스트 ${is429 ? '429 rate limit' : '일시 오류'}, ${Math.round(waitMs / 1000)}s 후 재시도 (${attempt + 1}/3)`);
        await new Promise((r) => setTimeout(r, waitMs));
      }
    }
    const usedStyle = style ?? this.defaultStyle;
    fs.writeFileSync(outPath, await postProcess(Buffer.from(b64, 'base64'), usedStyle));
    this.logger.log(`일러스트 생성: ${outPath} (${this.model}, ${style ?? this.defaultStyle})`);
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
