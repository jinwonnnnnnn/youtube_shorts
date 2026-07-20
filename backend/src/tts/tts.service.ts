import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class TtsService {
  private readonly logger = new Logger(TtsService.name);
  private readonly outputDir: string;

  constructor(private readonly config: ConfigService) {
    this.outputDir = config.get('AUDIO_OUTPUT_DIR', './generated/audio');
    fs.mkdirSync(this.outputDir, { recursive: true });
  }

  async synthesize(text: string, uploadId: string): Promise<string> {
    this.logger.log(`TTS 합성 시작 (${text.length}자)`);
    const outputPath = path.join(this.outputDir, `${uploadId}.mp3`);

    await new Promise<void>((resolve, reject) => {
      const proc = spawn('edge-tts', [
        '--voice', 'ko-KR-SunHiNeural',
        '--rate', '+8%',
        '--text', text,
        '--write-media', outputPath,
      ]);

      const stderr: string[] = [];
      proc.stderr.on('data', (d: Buffer) => stderr.push(d.toString()));
      proc.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`edge-tts 실패 (code ${code}): ${stderr.join('')}`));
      });
      proc.on('error', (err) => reject(new Error(`edge-tts 실행 오류: ${err.message}`)));
    });

    this.logger.log(`TTS 완료: ${outputPath}`);
    return outputPath;
  }
}
