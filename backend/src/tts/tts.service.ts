import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TextToSpeechClient } from '@google-cloud/text-to-speech';
import * as ffmpeg from 'fluent-ffmpeg';
import * as fs from 'fs';
import * as path from 'path';
import * as https from 'https';
import { spawn } from 'child_process';

const ELEVENLABS_VOICES: Record<string, string> = {
  'Funny Stories': 'pNInz6obpgDQGcFmaJgB',   // Adam — 밝고 에너지 있는 남성
  '이거누구잘못임?': 'TxGEqnHWrfWFTfGW9XjX',  // Josh — 차분하고 감성적
  '유익한영상': 'VR6AewLTigWG4xSOukaG',        // Arnold — 명확하고 신뢰감
};
const ELEVENLABS_MODEL = 'eleven_multilingual_v2';

// OpenAI TTS 카테고리별 음성 (gpt-4o-mini-tts) — 환경변수 OPENAI_TTS_VOICE로 전체 덮어쓰기 가능
const OPENAI_VOICES: Record<string, string> = {
  // 11/26 사용자 요청: 더 중성적인 목소리 → alloy (이전 coral 여성)
  'Funny Stories': 'alloy',
  '이거누구잘못임?': 'alloy',
  '유익한영상': 'alloy',
  '해외지식': 'onyx',   // 2번 채널 — 낮은 남성 내레이터 (12/01 사용자 요청)
};
// 재생 속도 (쇼츠 몰입감) — 환경변수 OPENAI_TTS_SPEED로 덮어쓰기 가능
const OPENAI_SPEED = 1.2;
// 카테고리별 말투 지시 (자연스러움 핵심)
// 11/26 사용자 요청: 반전 부분에서 갑자기 빨라지는 등 극적인 연출 금지 → 처음부터 끝까지 일정한 속도·톤, 성별 색 옅은 중성적 톤
const PACE = 'Keep the same steady pace and energy from the first sentence to the last: do not speed up, slow down, or get dramatic at the twist or punchline. ' +
  'Sound human and conversational, not robotic.';
const STEADY = `${PACE} Use a gender-neutral, calm and natural voice.`;
const OPENAI_INSTRUCTIONS: Record<string, string> = {
  'Funny Stories': `Speak in natural, casual Korean, like telling a funny story to a friend. ${STEADY}`,
  '이거누구잘못임?': `Speak in natural Korean, like sharing a relationship dilemma and asking for judgment. ${STEADY}`,
  '유익한영상': `Speak in clear, friendly, trustworthy Korean, like explaining a useful life tip. ${STEADY}`,
  // 2번 채널 어라운드월드 — 다큐 내레이터 톤
  // 12/01 사용자 요청: 신뢰감 있게 더 남성적인 목소리
  '해외지식': `Speak in clear, calm Korean like a trustworthy male documentary narrator with a low, warm voice, explaining a fascinating fact. ${PACE}`,
};

@Injectable()
export class TtsService {
  private readonly logger = new Logger(TtsService.name);
  private readonly outputDir: string;
  private readonly googleTts: TextToSpeechClient;
  private readonly elevenLabsKey: string | null;
  private readonly openaiKey: string | null;
  private readonly openaiVoiceOverride: string | null;
  private readonly openaiSpeed: number;
  // 1순위 음성 선택 (기본 openai = alloy 1.2배속, chirp = Google Chirp 3 HD)
  // Google Chirp 3 HD — 월 ~7,500자 사용량이면 사실상 0원. 바꾸기: fly secrets set CHIRP_VOICE=... / TTS_PRIMARY=openai
  private readonly primary: string;
  private readonly chirpVoice: string;
  private readonly chirpSpeed: number;

  constructor(private readonly config: ConfigService) {
    this.outputDir = config.get('AUDIO_OUTPUT_DIR', './generated/audio');
    fs.mkdirSync(this.outputDir, { recursive: true });
    this.googleTts = new TextToSpeechClient();
    this.elevenLabsKey = config.get('ELEVENLABS_API_KEY') ?? null;
    this.openaiKey = config.get('OPENAI_API_KEY') ?? null;
    this.openaiVoiceOverride = config.get('OPENAI_TTS_VOICE') ?? null;
    this.openaiSpeed = Number(config.get('OPENAI_TTS_SPEED') ?? OPENAI_SPEED);
    // 11/18: Chirp 전환 후 조회수 급락(76·25뷰 vs 이전 900~1,350) + 사용자 요청 → 기존 OpenAI coral 1.2배속으로 복귀. Chirp은 TTS_PRIMARY=chirp로 재사용 가능
    this.primary = config.get('TTS_PRIMARY', 'openai');
    this.chirpVoice = config.get('CHIRP_VOICE', 'ko-KR-Chirp3-HD-Aoede');
    this.chirpSpeed = Number(config.get('CHIRP_SPEED') ?? 1.1);
  }

  async synthesize(text: string, uploadId: string, category?: string): Promise<{ audioPath: string; vttPath: string; voice?: string }> {
    this.logger.log(`TTS 합성 시작 (${text.length}자) [${category}]`);

    // 1순위: Google Chirp 3 HD (한국어 원어민 음색) — 실패 시 OpenAI → Google Wavenet → edge-tts
    if (this.primary === 'chirp') {
      try {
        return await this.synthesizeWithChirp(text, uploadId);
      } catch (err) {
        this.logger.warn(`Chirp 3 HD 실패, 다음 폴백: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // OpenAI TTS (gpt-4o-mini-tts)
    if (this.openaiKey) {
      try {
        return await this.synthesizeWithOpenAI(text, uploadId, category ?? '');
      } catch (err) {
        this.logger.warn(`OpenAI TTS 실패, 다음 폴백: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    if (this.elevenLabsKey) {
      try {
        return await this.synthesizeWithElevenLabs(text, uploadId, category ?? '');
      } catch (err) {
        this.logger.warn(`ElevenLabs 실패, 다음 폴백: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // Google TTS (빌링 활성화 시) — 실패해도 edge-tts로 계속
    if (category === 'Funny Stories' || category === '이거누구잘못임?') {
      try {
        return await this.synthesizeWithGoogle(text, uploadId);
      } catch (err) {
        this.logger.warn(`Google TTS 실패, edge-tts로 폴백: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // 최종 보장 폴백 — edge-tts (무료, 빌링/키 불필요). OpenAI 일시 장애에도 업로드 유지
    return this.synthesizeWithEdge(text, uploadId, category);
  }

  // Chirp 3 HD는 기본 속도로 합성 후 ffmpeg atempo로 배속 (음높이 유지, API 속도 옵션 지원 여부와 무관하게 동작)
  private async synthesizeWithChirp(text: string, uploadId: string): Promise<{ audioPath: string; vttPath: string; voice?: string }> {
    const audioPath = path.join(this.outputDir, `${uploadId}.mp3`);
    const rawPath = path.join(this.outputDir, `${uploadId}.raw.mp3`);
    const vttPath = path.join(this.outputDir, `${uploadId}.vtt`);
    const [response] = await this.googleTts.synthesizeSpeech({
      input: { text },
      voice: { languageCode: 'ko-KR', name: this.chirpVoice },
      audioConfig: { audioEncoding: 'MP3' as const },
    });
    if (!response.audioContent) throw new Error('Chirp 응답에 오디오 없음');
    fs.writeFileSync(rawPath, response.audioContent as Buffer);
    if (Math.abs(this.chirpSpeed - 1) < 0.001) {
      fs.renameSync(rawPath, audioPath);
    } else {
      await new Promise<void>((resolve, reject) => {
        const proc = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-i', rawPath, '-filter:a', `atempo=${this.chirpSpeed}`, '-codec:a', 'libmp3lame', '-q:a', '2', audioPath]);
        const err: string[] = [];
        proc.stderr.on('data', (d) => err.push(String(d)));
        proc.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg atempo 실패 (${code}): ${err.join('').slice(0, 200)}`))));
        proc.on('error', reject);
      });
      fs.rmSync(rawPath, { force: true });
    }
    const duration = await this.getAudioDuration(audioPath);
    this.generateVtt(text, duration, vttPath);
    this.logger.log(`TTS 완료 (Chirp 3 HD ${this.chirpVoice}, ${this.chirpSpeed}배속): ${audioPath}`);
    return { audioPath, vttPath, voice: `chirp-${this.chirpVoice.split('-').pop()?.toLowerCase()}-${this.chirpSpeed}` };
  }

  private async synthesizeWithOpenAI(text: string, uploadId: string, category: string): Promise<{ audioPath: string; vttPath: string; voice?: string }> {
    const audioPath = path.join(this.outputDir, `${uploadId}.mp3`);
    const vttPath = path.join(this.outputDir, `${uploadId}.vtt`);
    const voice = this.openaiVoiceOverride ?? OPENAI_VOICES[category] ?? 'onyx';
    const instructions = OPENAI_INSTRUCTIONS[category] ?? OPENAI_INSTRUCTIONS['Funny Stories'];

    const body = JSON.stringify({
      model: 'gpt-4o-mini-tts',
      voice,
      input: text,
      instructions,
      speed: this.openaiSpeed,
      response_format: 'mp3',
    });

    await new Promise<void>((resolve, reject) => {
      const req = https.request(
        {
          hostname: 'api.openai.com',
          path: '/v1/audio/speech',
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${this.openaiKey}`,
            'Content-Length': Buffer.byteLength(body),
          },
          timeout: 90_000,
        },
        (res) => {
          if (res.statusCode !== 200) {
            const chunks: Buffer[] = [];
            res.on('data', (d: Buffer) => chunks.push(d));
            res.on('end', () => reject(new Error(`OpenAI TTS ${res.statusCode}: ${Buffer.concat(chunks).toString().slice(0, 200)}`)));
            return;
          }
          const file = fs.createWriteStream(audioPath);
          res.pipe(file);
          file.on('finish', () => file.close(() => resolve()));
          file.on('error', reject);
        },
      );
      req.on('timeout', () => { req.destroy(); reject(new Error('OpenAI TTS 타임아웃(90s)')); });
      req.on('error', reject);
      req.write(body);
      req.end();
    });

    const duration = await this.getAudioDuration(audioPath);
    this.generateVtt(text, duration, vttPath);
    this.logger.log(`TTS 완료 (OpenAI gpt-4o-mini-tts, ${voice}): ${audioPath}`);
    return { audioPath, vttPath, voice: `openai-${voice}-${this.openaiSpeed}` };
  }

  private async synthesizeWithElevenLabs(text: string, uploadId: string, category: string): Promise<{ audioPath: string; vttPath: string; voice?: string }> {
    const audioPath = path.join(this.outputDir, `${uploadId}.mp3`);
    const vttPath = path.join(this.outputDir, `${uploadId}.vtt`);
    const voiceId = ELEVENLABS_VOICES[category] ?? ELEVENLABS_VOICES['Funny Stories'];

    const body = JSON.stringify({
      text,
      model_id: ELEVENLABS_MODEL,
      voice_settings: { stability: 0.45, similarity_boost: 0.75, style: 0.3, use_speaker_boost: true },
    });

    await new Promise<void>((resolve, reject) => {
      const req = https.request(
        {
          hostname: 'api.elevenlabs.io',
          path: `/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'xi-api-key': this.elevenLabsKey!,
            'Content-Length': Buffer.byteLength(body),
          },
        },
        (res) => {
          if (res.statusCode !== 200) {
            const chunks: Buffer[] = [];
            res.on('data', (d: Buffer) => chunks.push(d));
            res.on('end', () => reject(new Error(`ElevenLabs ${res.statusCode}: ${Buffer.concat(chunks).toString().slice(0, 200)}`)));
            return;
          }
          const file = fs.createWriteStream(audioPath);
          res.pipe(file);
          file.on('finish', () => file.close(() => resolve()));
          file.on('error', reject);
        },
      );
      req.on('error', reject);
      req.write(body);
      req.end();
    });

    const duration = await this.getAudioDuration(audioPath);
    this.generateVtt(text, duration, vttPath);
    this.logger.log(`TTS 완료 (ElevenLabs ${voiceId.slice(0, 8)}..): ${audioPath}`);
    return { audioPath, vttPath, voice: 'elevenlabs' };
  }

  private async synthesizeWithEdge(text: string, uploadId: string, category?: string): Promise<{ audioPath: string; vttPath: string; voice?: string }> {
    const audioPath = path.join(this.outputDir, `${uploadId}.mp3`);
    const vttPath = path.join(this.outputDir, `${uploadId}.vtt`);

    // 스토리 카테고리는 OpenAI coral(여성)과 어울리는 여성 음성으로 폴백
    const isStory = category === 'Funny Stories' || category === '이거누구잘못임?';
    const voice = isStory ? 'ko-KR-SunHiNeural' : 'ko-KR-HyunsuNeural'; // SunHi: 밝고 친근한 여성
    const rate = '+20%'; // coral의 speed 1.2와 유사하게

    await new Promise<void>((resolve, reject) => {
      const proc = spawn('edge-tts', [
        '--voice', voice,
        '--rate', rate,
        '--text', text,
        '--write-media', audioPath,
        '--write-subtitles', vttPath,
      ]);
      const stderr: string[] = [];
      proc.stderr.on('data', (d: Buffer) => stderr.push(d.toString()));
      proc.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`edge-tts 실패 (code ${code}): ${stderr.join('')}`));
      });
      proc.on('error', (err) => reject(new Error(`edge-tts 실행 오류: ${err.message}`)));
    });

    this.logger.log(`TTS 완료 (Edge ${voice}): ${audioPath}`);
    return { audioPath, vttPath, voice: `edge-${voice}` };
  }

  private async synthesizeWithGoogle(text: string, uploadId: string): Promise<{ audioPath: string; vttPath: string; voice?: string }> {
    const audioPath = path.join(this.outputDir, `${uploadId}.mp3`);
    const vttPath = path.join(this.outputDir, `${uploadId}.vtt`);

    const [response] = await this.googleTts.synthesizeSpeech({
      input: { text },
      voice: { languageCode: 'ko-KR', name: 'ko-KR-Wavenet-D' },
      audioConfig: { audioEncoding: 'MP3' as const, speakingRate: 1.05, pitch: -2.0 },
    });

    fs.writeFileSync(audioPath, response.audioContent as Buffer);
    const duration = await this.getAudioDuration(audioPath);
    this.generateVtt(text, duration, vttPath);
    this.logger.log(`TTS 완료 (Google Wavenet-D 남성): ${audioPath}`);
    return { audioPath, vttPath, voice: 'google-wavenet-d' };
  }

  private generateVtt(text: string, totalDuration: number, vttPath: string): void {
    const MAX_CHARS = 15;
    const words = text.split(/\s+/).filter(Boolean);
    const chunks: string[] = [];
    let cur = '';
    for (const word of words) {
      if (cur && (cur + word).length > MAX_CHARS) { chunks.push(cur.trim()); cur = word + ' '; }
      else { cur += word + ' '; }
    }
    if (cur.trim()) chunks.push(cur.trim());
    const totalChars = chunks.reduce((sum, c) => sum + c.length, 0);
    const fmt = (s: number) => {
      const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = (s % 60).toFixed(3);
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(6, '0')}`;
    };
    const lines = ['WEBVTT', ''];
    let elapsed = 0;
    for (let i = 0; i < chunks.length; i++) {
      const chunkDuration = (chunks[i].length / totalChars) * totalDuration;
      const end = elapsed + chunkDuration;
      lines.push(`${i + 1}`, `${fmt(elapsed)} --> ${fmt(end)}`, chunks[i], '');
      elapsed = end;
    }
    fs.writeFileSync(vttPath, lines.join('\n'), 'utf8');
  }

  private getAudioDuration(audioPath: string): Promise<number> {
    return new Promise((resolve, reject) => {
      ffmpeg.ffprobe(audioPath, (err, metadata) => {
        if (err) reject(err);
        else resolve(metadata.format.duration ?? 50);
      });
    });
  }
}
