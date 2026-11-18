import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TextToSpeechClient } from '@google-cloud/text-to-speech';
import { spawn } from 'child_process';
import * as fs from 'fs';
import * as https from 'https';
import * as os from 'os';
import * as path from 'path';
import { IllustrationService } from '../illustration/illustration.service';

// 스타일 비교 샘플 — 같은 장면·같은 대사로 그림체 5종 + 목소리 5종을 만들어 비교 (11/17 "AI 티" 개선 실험)
// 운영 파이프라인과 분리. 비용 보호: 10분에 1회만 실행
const SAMPLE_SCENE =
  'a Korean college student who dozed off at a lecture desk jolts awake in shock, ' +
  'while the professor at the blackboard points at him';
const SAMPLE_LINE =
  '쉬는 시간에 깜빡 졸고 있었는데, 갑자기 교수님이 냉 냉 냉 하는 거야. 깜짝 놀라서 벌떡 깼지. ' +
  '근데 알고 보니 냉냉냉이 아니라 영영영이었던 거야. 너도 졸다가 이런 적 있어?';

const CURRENT_INSTRUCTIONS =
  'Speak in a natural, casual Korean young woman tone, lively and friendly like telling a funny story to a close friend. Sound human and conversational, not robotic.';
const NATIVE_INSTRUCTIONS =
  'You are a Korean woman in her 20s telling a friend a funny thing that happened, in casual 반말. ' +
  'Use natural Korean intonation, not an announcer or English-accented reading. Vary pace: speed up while building tension, ' +
  'pause briefly before the punchline, let a small laugh slip into the punchline. Never sound like reading a script.';

export interface SampleItem { id: string; label: string; mime: string; data?: string; error?: string }

@Injectable()
export class LabService {
  private readonly logger = new Logger(LabService.name);
  private lastRun = 0;
  private readonly openaiKey: string | null;

  constructor(config: ConfigService, private readonly illustration: IllustrationService) {
    this.openaiKey = config.get('OPENAI_API_KEY') ?? null;
  }

  async styleSamples(onlyStyles?: string[]): Promise<{ line: string; scene: string; images: SampleItem[]; voices: SampleItem[] }> {
    const wait = 10 * 60_000 - (Date.now() - this.lastRun);
    if (wait > 0) throw new Error(`샘플은 10분에 1회만 생성 (비용 보호) — ${Math.ceil(wait / 60000)}분 후 다시 시도`);
    this.lastRun = Date.now();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lab-'));
    this.logger.log('스타일 비교 샘플 생성 시작');

    const run = async (id: string, label: string, mime: string, fn: () => Promise<string>): Promise<SampleItem> => {
      try {
        const file = await fn();
        return { id, label, mime, data: fs.readFileSync(file).toString('base64') };
      } catch (e) {
        return { id, label, mime, error: e instanceof Error ? e.message.slice(0, 300) : String(e) };
      }
    };

    if (onlyStyles?.length) {
      const images = await Promise.all(onlyStyles.map((st) =>
        run(`img-${st}`, st, 'image/png', () => this.illustration.generate(SAMPLE_SCENE, path.join(dir, `${st}.png`), st))));
      fs.rmSync(dir, { recursive: true, force: true });
      return { line: SAMPLE_LINE, scene: SAMPLE_SCENE, images, voices: [] };
    }
    const [images, voices] = await Promise.all([
      Promise.all([
        run('img-cute', '현재: 귀여운 파스텔 2등신', 'image/png', () => this.illustration.generate(SAMPLE_SCENE, path.join(dir, 'cute.png'), 'cute')),
        run('img-webtoon', '한국 웹툰체', 'image/png', () => this.illustration.generate(SAMPLE_SCENE, path.join(dir, 'webtoon.png'), 'webtoon')),
        run('img-photoreal', '자연스러운 실사풍', 'image/png', () => this.illustration.generate(SAMPLE_SCENE, path.join(dir, 'photoreal.png'), 'photoreal')),
        run('img-lineart', '미니멀 선화 A (얼굴 없음)', 'image/png', () => this.illustration.generate(SAMPLE_SCENE, path.join(dir, 'lineart.png'), 'lineart')),
        run('img-lineart-face', '미니멀 선화 B (최소 표정)', 'image/png', () => this.illustration.generate(SAMPLE_SCENE, path.join(dir, 'lineart-face.png'), 'lineart-face')),
        run('img-lineart-face-dark', '미니멀 선화 B — 검정 배경·흰 선 (운영)', 'image/png', () => this.illustration.generate(SAMPLE_SCENE, path.join(dir, 'lineart-face-dark.png'), 'lineart-face-dark')),
      ]),
      Promise.all([
        run('v-current', '현재: OpenAI coral 1.2배속', 'audio/mpeg', () => this.openaiTts('coral', 1.2, CURRENT_INSTRUCTIONS, path.join(dir, 'v1.mp3'))),
        run('v-openai-native', 'OpenAI nova 1.0배속 + 한국어 원어민 말투 지시', 'audio/mpeg', () => this.openaiTts('nova', 1.0, NATIVE_INSTRUCTIONS, path.join(dir, 'v2.mp3'))),
        run('v-chirp-f', 'Google Chirp 3 HD 여성 (Aoede)', 'audio/mpeg', () => this.googleTts('ko-KR-Chirp3-HD-Aoede', path.join(dir, 'v3.mp3'))),
        run('v-chirp-m', 'Google Chirp 3 HD 남성 (Charon)', 'audio/mpeg', () => this.googleTts('ko-KR-Chirp3-HD-Charon', path.join(dir, 'v4.mp3'))),
        run('v-edge', '무료 edge-tts (SunHi)', 'audio/mpeg', () => this.edgeTts('ko-KR-SunHiNeural', path.join(dir, 'v5.mp3'))),
      ]),
    ]);
    fs.rmSync(dir, { recursive: true, force: true });
    this.logger.log(`샘플 완료: 이미지 ${images.filter((i) => i.data).length}/6, 목소리 ${voices.filter((v) => v.data).length}/5`);
    return { line: SAMPLE_LINE, scene: SAMPLE_SCENE, images, voices };
  }

  private openaiTts(voice: string, speed: number, instructions: string, out: string): Promise<string> {
    if (!this.openaiKey) return Promise.reject(new Error('OPENAI_API_KEY 없음'));
    const body = JSON.stringify({ model: 'gpt-4o-mini-tts', voice, input: SAMPLE_LINE, instructions, speed, response_format: 'mp3' });
    return new Promise((resolve, reject) => {
      const req = https.request(
        { hostname: 'api.openai.com', path: '/v1/audio/speech', method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.openaiKey}`, 'Content-Length': Buffer.byteLength(body) } },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (d: Buffer) => chunks.push(d));
          res.on('end', () => {
            const buf = Buffer.concat(chunks);
            if (res.statusCode !== 200) return reject(new Error(`OpenAI TTS ${res.statusCode}: ${buf.toString().slice(0, 200)}`));
            fs.writeFileSync(out, buf);
            resolve(out);
          });
        },
      );
      req.setTimeout(60_000, () => req.destroy(new Error('timeout')));
      req.on('error', reject);
      req.write(body);
      req.end();
    });
  }

  private async googleTts(name: string, out: string): Promise<string> {
    const client = new TextToSpeechClient();
    const [res] = await client.synthesizeSpeech({
      input: { text: SAMPLE_LINE },
      voice: { languageCode: 'ko-KR', name },
      audioConfig: { audioEncoding: 'MP3' },
    });
    fs.writeFileSync(out, res.audioContent as Buffer);
    return out;
  }

  private edgeTts(voice: string, out: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const proc = spawn('edge-tts', ['--voice', voice, '--text', SAMPLE_LINE, '--write-media', out]);
      const err: string[] = [];
      proc.stderr.on('data', (d) => err.push(String(d)));
      proc.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`edge-tts ${code}: ${err.join('').slice(0, 200)}`))));
      proc.on('error', reject);
    });
  }
}
