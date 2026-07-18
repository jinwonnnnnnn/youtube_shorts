import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { spawn } from 'child_process';
import * as ffmpeg from 'fluent-ffmpeg';
import * as fs from 'fs';
import * as path from 'path';
import { ImageService } from './image.service';
import { FootageService } from '../footage/footage.service';

export interface VideoAssembleOptions {
  audioPath: string;
  script: string;
  title: string;
  category: string;
  uploadId: string;
  pexelsQuery?: string;
}

@Injectable()
export class VideoService {
  private readonly logger = new Logger(VideoService.name);
  private readonly outputDir: string;

  constructor(
    private readonly config: ConfigService,
    private readonly imageService: ImageService,
    private readonly footage: FootageService,
  ) {
    this.outputDir = config.get('VIDEO_OUTPUT_DIR', './generated/videos');
    fs.mkdirSync(this.outputDir, { recursive: true });
  }

  async assemble(options: VideoAssembleOptions): Promise<string> {
    const { audioPath, script, title, category, uploadId, pexelsQuery } = options;
    const outputPath = path.join(this.outputDir, `${uploadId}.mp4`);
    const audioDuration = await this.getAudioDuration(audioPath);
    const srtPath = await this.writeSrt(script, audioDuration, uploadId);

    let footagePath: string | null = null;

    // 1. Pexels footage 시도
    if (pexelsQuery) {
      try {
        this.logger.log(`Pexels 영상 소재 다운로드 중... (query: ${pexelsQuery})`);
        footagePath = await this.footage.downloadFootage(pexelsQuery, audioDuration + 10, this.outputDir, uploadId);
        this.logger.log('Pexels 영상 다운로드 완료');
      } catch (err) {
        this.logger.warn(`Pexels 다운로드 실패, 정적 배경으로 폴백: ${err instanceof Error ? err.message : String(err)}`);
        footagePath = null;
      }
    }

    let frames: { framePath: string; start: number; end: number }[];
    const extractedBgFrames: string[] = [];

    if (footagePath) {
      // 2a. Pexels footage → 각 자막 타임스탬프에서 프레임 추출
      this.logger.log('footage 프레임 기반 자막 생성 중...');
      const srtContent = fs.readFileSync(srtPath, 'utf8');
      const chunks = this.imageService.parseSubtitleChunks(srtContent, audioDuration);

      const allFrames: { framePath: string; start: number; end: number; isHook?: boolean }[] = [];

      // 훅 프레임 (t=0 footage 프레임)
      const hookBgPath = path.join(this.outputDir, `${uploadId}_hookbg.png`);
      await this.footage.extractFrameAt(footagePath, 0, hookBgPath);
      extractedBgFrames.push(hookBgPath);
      const hookPath = path.join(this.outputDir, `${uploadId}_hook.png`);
      await this.imageService.generateHookFrame(hookBgPath, title, category, hookPath);
      allFrames.push({ framePath: hookPath, start: 0, end: 1.5, isHook: true });

      // 자막 프레임
      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i];
        const progress = chunk.end / audioDuration;
        const bgFramePath = path.join(this.outputDir, `${uploadId}_bgf_${i}.png`);
        await this.footage.extractFrameAt(footagePath, Math.max(0, chunk.start), bgFramePath);
        extractedBgFrames.push(bgFramePath);

        const framePath = path.join(this.outputDir, `${uploadId}_sub_${String(i).padStart(4, '0')}.png`);
        await this.imageService.generateSubtitleFrame(bgFramePath, chunk.text, category, progress, framePath);
        allFrames.push({ framePath, start: chunk.start, end: chunk.end });
      }

      this.logger.log(`총 ${allFrames.length}개 프레임 생성 완료 (footage 배경)`);
      frames = allFrames;
    } else {
      // 2b. 폴백: 기존 정적 배경
      this.logger.log('정적 배경 생성 중...');
      const bgPath = await this.imageService.generateBackground(category, title, this.outputDir, uploadId);
      frames = await this.imageService.generateSubtitleFrames(
        bgPath, srtPath, this.outputDir, uploadId, category, title, audioDuration,
      );
      extractedBgFrames.push(bgPath);
    }

    // 3. FFmpeg concat 리스트 생성
    const concatListPath = path.join(this.outputDir, `${uploadId}_concat.txt`);
    await this.buildConcatList(frames, concatListPath, audioDuration);

    // 4. FFmpeg 영상 조립
    this.logger.log('FFmpeg 영상 조립 중...');
    await this.runFfmpeg(concatListPath, audioPath, outputPath);

    // 5. 임시 파일 정리
    const allTempFiles = [
      srtPath,
      concatListPath,
      ...extractedBgFrames,
      ...frames.map((f) => f.framePath),
    ];
    if (footagePath) allTempFiles.push(footagePath);
    this.cleanup(allTempFiles);

    return outputPath;
  }

  private async buildConcatList(
    frames: { framePath: string; start: number; end: number }[],
    concatListPath: string,
    totalDuration: number,
  ): Promise<void> {
    const lines: string[] = [];
    let prevEnd = 0;
    const p = (f: string) => path.resolve(f).replace(/'/g, "'\\''");

    for (const frame of frames) {
      const effectiveStart = Math.max(frame.start, prevEnd);
      if (effectiveStart >= frame.end - 0.02) continue;

      if (effectiveStart > prevEnd + 0.05 && frames.length > 0) {
        // gap → 이전 프레임 재사용
        const lastFrame = lines.length >= 2 ? lines[lines.length - 2].replace("file '", '').replace("'", '') : p(frames[0].framePath);
        lines.push(`file '${lastFrame}'`);
        lines.push(`duration ${(effectiveStart - prevEnd).toFixed(3)}`);
      }

      lines.push(`file '${p(frame.framePath)}'`);
      lines.push(`duration ${(frame.end - effectiveStart).toFixed(3)}`);
      prevEnd = frame.end;
    }

    if (prevEnd < totalDuration - 0.05 && frames.length > 0) {
      const lastFrame = p(frames[frames.length - 1].framePath);
      lines.push(`file '${lastFrame}'`);
      lines.push(`duration ${(totalDuration - prevEnd).toFixed(3)}`);
    }

    if (frames.length > 0) {
      lines.push(`file '${p(frames[frames.length - 1].framePath)}'`);
    }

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

  private cleanup(files: string[]): void {
    for (const f of files) {
      try { fs.unlinkSync(f); } catch { /* ignore */ }
    }
  }
}
