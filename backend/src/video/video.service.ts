import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { spawn } from 'child_process';
import * as ffmpeg from 'fluent-ffmpeg';
import * as fs from 'fs';
import * as path from 'path';
import { ImageService } from './image.service';

export interface VideoAssembleOptions {
  audioPath: string;
  script: string;
  title: string;
  category: string;
  uploadId: string;
}

@Injectable()
export class VideoService {
  private readonly logger = new Logger(VideoService.name);
  private readonly outputDir: string;

  constructor(
    private readonly config: ConfigService,
    private readonly imageService: ImageService,
  ) {
    this.outputDir = config.get('VIDEO_OUTPUT_DIR', './generated/videos');
    fs.mkdirSync(this.outputDir, { recursive: true });
  }

  async assemble(options: VideoAssembleOptions): Promise<string> {
    const { audioPath, script, title, category, uploadId } = options;
    const outputPath = path.join(this.outputDir, `${uploadId}.mp4`);

    // 1. 오디오 길이 먼저 측정
    const audioDuration = await this.getAudioDuration(audioPath);
    const srtPath = await this.writeSrt(script, audioDuration, uploadId);

    // 2. 배경 이미지 생성
    this.logger.log('배경 이미지 생성 중...');
    const bgPath = await this.imageService.generateBackground(category, title, this.outputDir, uploadId);

    // 3. 자막 프레임 생성 (훅 포함, 단어 청크 분할)
    this.logger.log('자막 프레임 생성 중...');
    const frames = await this.imageService.generateSubtitleFrames(
      bgPath, srtPath, this.outputDir, uploadId, category, title, audioDuration,
    );

    // 4. FFmpeg concat 리스트 생성
    const concatListPath = path.join(this.outputDir, `${uploadId}_concat.txt`);
    await this.buildConcatList(bgPath, frames, concatListPath, audioDuration);

    // 4. FFmpeg로 영상 조립
    this.logger.log('FFmpeg 영상 조립 중...');
    await this.runFfmpeg(concatListPath, audioPath, outputPath);

    // 5. 임시 파일 정리
    this.cleanup(bgPath, frames.map((f) => f.framePath), concatListPath, srtPath);


    return outputPath;
  }

  private async buildConcatList(
    bgPath: string,
    frames: { framePath: string; start: number; end: number }[],
    concatListPath: string,
    totalDuration: number,
  ): Promise<void> {
    const lines: string[] = [];
    let prevEnd = 0;
    const p = (f: string) => path.resolve(f).replace(/'/g, "'\\''");

    for (const frame of frames) {
      // 훅 프레임 등 이전 프레임과 겹치면 앞부분 건너뜀
      const effectiveStart = Math.max(frame.start, prevEnd);
      if (effectiveStart >= frame.end - 0.02) continue; // 완전히 겹침

      // gap → 배경만 표시
      if (effectiveStart > prevEnd + 0.05) {
        lines.push(`file '${p(bgPath)}'`);
        lines.push(`duration ${(effectiveStart - prevEnd).toFixed(3)}`);
      }
      lines.push(`file '${p(frame.framePath)}'`);
      lines.push(`duration ${(frame.end - effectiveStart).toFixed(3)}`);
      prevEnd = frame.end;
    }

    if (prevEnd < totalDuration - 0.05) {
      lines.push(`file '${p(bgPath)}'`);
      lines.push(`duration ${(totalDuration - prevEnd).toFixed(3)}`);
    }

    // concat demuxer는 마지막 파일을 한 번 더 명시해야 함
    const lastFrame = frames.length > 0 ? frames[frames.length - 1].framePath : bgPath;
    lines.push(`file '${p(lastFrame)}'`);

    fs.writeFileSync(concatListPath, lines.join('\n'), 'utf8');
  }

  private runFfmpeg(concatListPath: string, audioPath: string, outputPath: string): Promise<void> {
    const args = [
      '-y',
      '-f', 'concat',
      '-safe', '0',
      '-i', path.resolve(concatListPath),
      '-i', path.resolve(audioPath),
      '-c:v', 'libx264',
      '-preset', 'fast',
      '-crf', '20',
      '-c:a', 'aac',
      '-b:a', '128k',
      '-shortest',
      '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart',
      '-vf', 'scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2',
      path.resolve(outputPath),
    ];

    return new Promise((resolve, reject) => {
      const proc = spawn('ffmpeg', args);
      const stderr: string[] = [];

      proc.stderr.on('data', (d: Buffer) => stderr.push(d.toString()));
      proc.on('close', (code) => {
        if (code === 0) {
          this.logger.log(`영상 조립 완료: ${outputPath}`);
          resolve();
        } else {
          reject(new Error(`FFmpeg 오류 (code ${code}): ${stderr.slice(-3).join('')}`));
        }
      });
      proc.on('error', reject);
    });
  }

  private async writeSrt(script: string, duration: number, uploadId: string): Promise<string> {
    const sentences = script.match(/[^.!?。\n]+[.!?。]?/g)?.filter((s) => s.trim()) ?? [script];
    const timePerSentence = duration / sentences.length;

    const srtContent = sentences
      .map((sentence, i) => {
        const start = i * timePerSentence;
        const end = Math.min((i + 1) * timePerSentence - 0.1, duration);
        return [i + 1, `${this.toSrtTime(start)} --> ${this.toSrtTime(end)}`, sentence.trim(), ''].join('\n');
      })
      .join('\n');

    const srtPath = path.join(this.outputDir, `${uploadId}.srt`);
    fs.writeFileSync(srtPath, srtContent, 'utf8');
    return srtPath;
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

  private cleanup(...args: (string | string[])[]): void {
    for (const item of args) {
      const files = Array.isArray(item) ? item : [item];
      for (const f of files) {
        try { fs.unlinkSync(f); } catch { /* 무시 */ }
      }
    }
  }
}
