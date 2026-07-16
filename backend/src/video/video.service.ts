import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { spawn } from 'child_process';
import * as ffmpeg from 'fluent-ffmpeg';
import * as fs from 'fs';
import * as path from 'path';

export interface VideoAssembleOptions {
  audioPath: string;
  script: string;
  title: string;
  category: string;
  uploadId: string;
}

const CATEGORY_COLORS: Record<string, { bg: string; accent: string }> = {
  'AI & Technology': { bg: '0a0a2e', accent: '6c63ff' },
  'Life Hacks':      { bg: '0d1b0d', accent: '4caf50' },
  'Quick Facts':     { bg: '1a0a00', accent: 'ff9800' },
  'Finance Tips':    { bg: '0a1628', accent: '2196f3' },
  'Health & Fitness':{ bg: '1a0a1a', accent: 'e91e63' },
};

@Injectable()
export class VideoService {
  private readonly logger = new Logger(VideoService.name);
  private readonly outputDir: string;

  constructor(private readonly config: ConfigService) {
    this.outputDir = config.get('VIDEO_OUTPUT_DIR', './generated/videos');
    fs.mkdirSync(this.outputDir, { recursive: true });
  }

  async assemble(options: VideoAssembleOptions): Promise<string> {
    const { audioPath, script, title, category, uploadId } = options;
    const outputPath = path.join(this.outputDir, `${uploadId}.mp4`);
    const srtPath = await this.writeSrt(script, audioPath, uploadId);

    const colors = CATEGORY_COLORS[category] ?? { bg: '111111', accent: 'ffffff' };
    const safeTitle = title.replace(/['"\\:]/g, '').substring(0, 30);
    const safeCategory = category.replace(/['"\\:&]/g, '').toUpperCase();

    const absAudio = path.resolve(audioPath);
    const absSrt = path.resolve(srtPath);
    const absOutput = path.resolve(outputPath);

    this.logger.log(`비디오 조립 시작: ${uploadId}`);

    // macOS 기본 한국어 폰트
    const fontPath = '/System/Library/Fonts/Supplemental/AppleGothic.ttf';
    const hasFont = fs.existsSync(fontPath);
    const fontOpt = hasFont ? `fontfile=${fontPath}:` : '';

    // SRT 경로 콜론 이스케이프 (FFmpeg 필터 파서 요구사항)
    const escapedSrt = absSrt.replace(/\\/g, '/').replace(/:/g, '\\:');

    // drawtext는 ffmpeg freetype 지원 필요 — 설치 여부에 따라 자동 선택
    const hasDrawtext = await this.checkFilter('drawtext');

    const vfParts = [
      `drawbox=x=0:y=0:w=1080:h=12:color=0x${colors.accent}@1.0:t=fill`,
      `drawbox=x=0:y=1908:w=1080:h=12:color=0x${colors.accent}@1.0:t=fill`,
    ];

    if (hasDrawtext) {
      vfParts.push(
        `drawtext=${fontOpt}text='${safeCategory}':fontsize=32:fontcolor=0x${colors.accent}:x=(w-text_w)/2:y=40`,
        `drawtext=${fontOpt}text='${safeTitle}':fontsize=36:fontcolor=white:x=(w-text_w)/2:y=110`,
      );

      // SRT 자막 (subtitles 필터)
      const escapedSrt = absSrt.replace(/\\/g, '/').replace(/[[\]]/g, '\\$&');
      vfParts.push(
        `subtitles=filename='${escapedSrt}':force_style='Fontsize=30,PrimaryColour=&H00FFFFFF,BackColour=&H80000000,Outline=0,Shadow=0,MarginV=160,Alignment=2,Bold=1'`,
      );
    }

    const vf = vfParts.join(',');

    const args = [
      '-y',
      '-f', 'lavfi',
      '-i', `color=c=#${colors.bg}:size=1080x1920:rate=30`,
      '-i', absAudio,
      '-vf', vf,
      '-c:v', 'libx264',
      '-preset', 'fast',
      '-crf', '20',
      '-c:a', 'aac',
      '-b:a', '128k',
      '-shortest',
      '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart',
      absOutput,
    ];

    return new Promise((resolve, reject) => {
      const proc = spawn('ffmpeg', args);
      const stderr: string[] = [];

      proc.stderr.on('data', (d: Buffer) => stderr.push(d.toString()));
      proc.on('close', (code) => {
        if (code === 0) {
          this.logger.log(`비디오 조립 완료: ${absOutput}`);
          resolve(absOutput);
        } else {
          const errMsg = stderr.slice(-5).join('');
          this.logger.error(`FFmpeg 종료 코드 ${code}: ${errMsg}`);
          reject(new Error(`FFmpeg 오류 (code ${code}): ${errMsg}`));
        }
      });
      proc.on('error', reject);
    });
  }

  private async writeSrt(script: string, audioPath: string, uploadId: string): Promise<string> {
    const duration = await this.getAudioDuration(audioPath);
    const sentences = script.match(/[^.!?。]+[.!?。]?/g) ?? [script];
    const timePerSentence = duration / sentences.length;

    const srtContent = sentences
      .map((sentence, i) => {
        const start = i * timePerSentence;
        const end = Math.min((i + 1) * timePerSentence, duration);
        return [i + 1, `${this.toSrtTime(start)} --> ${this.toSrtTime(end)}`, sentence.trim(), ''].join('\n');
      })
      .join('\n');

    const srtPath = path.join(this.outputDir, `${uploadId}.srt`);
    fs.writeFileSync(srtPath, srtContent, 'utf8');
    return srtPath;
  }

  private checkFilter(filterName: string): Promise<boolean> {
    return new Promise((resolve) => {
      const proc = spawn('ffmpeg', ['-filters']);
      let out = '';
      proc.stdout.on('data', (d: Buffer) => (out += d.toString()));
      proc.stderr.on('data', (d: Buffer) => (out += d.toString()));
      proc.on('close', () => resolve(out.includes(` ${filterName} `)));
    });
  }

  private getAudioDuration(audioPath: string): Promise<number> {
    return new Promise((resolve, reject) => {
      ffmpeg.ffprobe(audioPath, (err, metadata) => {
        if (err) reject(err);
        else resolve(metadata.format.duration ?? 55);
      });
    });
  }

  private toSrtTime(seconds: number): string {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    const ms = Math.floor((seconds % 1) * 1000);
    return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':') + ',' + String(ms).padStart(3, '0');
  }
}
