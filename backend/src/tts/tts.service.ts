import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TextToSpeechClient } from '@google-cloud/text-to-speech';
import { spawn } from 'child_process';
import * as ffmpeg from 'fluent-ffmpeg';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class TtsService {
  private readonly logger = new Logger(TtsService.name);
  private readonly outputDir: string;
  private readonly googleTts: TextToSpeechClient;

  constructor(private readonly config: ConfigService) {
    this.outputDir = config.get('AUDIO_OUTPUT_DIR', './generated/audio');
    fs.mkdirSync(this.outputDir, { recursive: true });
    this.googleTts = new TextToSpeechClient();
  }

  async synthesize(text: string, uploadId: string, category?: string): Promise<{ audioPath: string; vttPath: string }> {
    this.logger.log(`TTS 합성 시작 (${text.length}자)`);

    if (category === 'Funny Stories') {
      return this.synthesizeWithGoogle(text, uploadId);
    }
    return this.synthesizeWithEdge(text, uploadId);
  }

  private async synthesizeWithEdge(text: string, uploadId: string): Promise<{ audioPath: string; vttPath: string }> {
    const audioPath = path.join(this.outputDir, `${uploadId}.mp3`);
    const vttPath = path.join(this.outputDir, `${uploadId}.vtt`);

    await new Promise<void>((resolve, reject) => {
      const proc = spawn('edge-tts', [
        '--voice', 'ko-KR-HyunsuNeural',
        '--rate', '+0%',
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

    this.logger.log(`TTS 완료 (Edge HyunsuNeural): ${audioPath}`);
    return { audioPath, vttPath };
  }

  private async synthesizeWithGoogle(text: string, uploadId: string): Promise<{ audioPath: string; vttPath: string }> {
    const audioPath = path.join(this.outputDir, `${uploadId}.mp3`);
    const vttPath = path.join(this.outputDir, `${uploadId}.vtt`);

    const [response] = await this.googleTts.synthesizeSpeech({
      input: { text },
      voice: { languageCode: 'ko-KR', name: 'ko-KR-Wavenet-D' },
      audioConfig: {
        audioEncoding: 'MP3' as const,
        speakingRate: 1.05,
        pitch: -2.0,
      },
    });

    fs.writeFileSync(audioPath, response.audioContent as Buffer);

    const duration = await this.getAudioDuration(audioPath);
    this.generateVtt(text, duration, vttPath);

    this.logger.log(`TTS 완료 (Google Wavenet-D 남성): ${audioPath}`);
    return { audioPath, vttPath };
  }

  private generateVtt(text: string, totalDuration: number, vttPath: string): void {
    const MAX_CHARS = 15;
    const words = text.split(/\s+/).filter(Boolean);
    const chunks: string[] = [];
    let cur = '';

    for (const word of words) {
      if (cur && (cur + word).length > MAX_CHARS) {
        chunks.push(cur.trim());
        cur = word + ' ';
      } else {
        cur += word + ' ';
      }
    }
    if (cur.trim()) chunks.push(cur.trim());

    const totalChars = chunks.reduce((sum, c) => sum + c.length, 0);
    const fmt = (s: number) => {
      const h = Math.floor(s / 3600);
      const m = Math.floor((s % 3600) / 60);
      const sec = (s % 60).toFixed(3);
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
