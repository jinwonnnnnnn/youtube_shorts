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
  vttPath: string;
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
    const { audioPath, vttPath, title, category, uploadId, pexelsQuery } = options;
    const outputPath = path.join(this.outputDir, `${uploadId}.mp4`);
    const audioDuration = await this.getAudioDuration(audioPath);
    const vttContent = fs.readFileSync(vttPath, 'utf8');
    const subtitleChunks = this.parseVttToChunks(vttContent);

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
      const chunks = subtitleChunks;

      const allFrames: { framePath: string; start: number; end: number; isHook?: boolean }[] = [];

      // footage 실제 길이 조회 (seek 클램핑용)
      const footageDuration = await this.getAudioDuration(footagePath);
      const safeSeek = (t: number) => Math.min(Math.max(0, t), Math.max(0, footageDuration - 1));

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
        await this.footage.extractFrameAt(footagePath, safeSeek(chunk.start), bgFramePath);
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
      frames = await this.imageService.generateSubtitleFramesFromChunks(
        bgPath, subtitleChunks, this.outputDir, uploadId, category, title, audioDuration,
      );
      extractedBgFrames.push(bgPath);
    }

    // 3. FFmpeg concat 리스트 생성
    const concatListPath = path.join(this.outputDir, `${uploadId}_concat.txt`);
    await this.buildConcatList(frames, concatListPath, audioDuration);

    const allTempFiles = [
      vttPath,
      concatListPath,
      ...extractedBgFrames,
      ...frames.map((f) => f.framePath),
    ];
    if (footagePath) allTempFiles.push(footagePath);

    try {
      // 4. FFmpeg 영상 조립
      this.logger.log('FFmpeg 영상 조립 중...');
      await this.runFfmpeg(concatListPath, audioPath, outputPath);
    } finally {
      // 5. 임시 파일 정리 (성공/실패 무관)
      this.cleanup(allTempFiles);
    }

    return outputPath;
  }

  private async buildConcatList(
    frames: { framePath: string; start: number; end: number }[],
    concatListPath: string,
    totalDuration: number,
  ): Promise<void> {
    const lines: string[] = [];
    let prevEnd = 0;
    let lastFramePath = frames.length > 0 ? path.resolve(frames[0].framePath) : '';
    const p = (f: string) => path.resolve(f).replace(/'/g, "'\\''");

    for (const frame of frames) {
      const effectiveStart = Math.max(frame.start, prevEnd);
      if (effectiveStart >= frame.end - 0.02) continue;

      if (effectiveStart > prevEnd + 0.05 && lastFramePath) {
        lines.push(`file '${lastFramePath.replace(/'/g, "'\\''")}'`);
        lines.push(`duration ${(effectiveStart - prevEnd).toFixed(3)}`);
      }

      lines.push(`file '${p(frame.framePath)}'`);
      lines.push(`duration ${(frame.end - effectiveStart).toFixed(3)}`);
      lastFramePath = path.resolve(frame.framePath);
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

  private parseVttToChunks(vttContent: string, maxChars = 16): { text: string; start: number; end: number }[] {
    const toSec = (t: string): number => {
      const parts = t.trim().split(':');
      if (parts.length === 3) return +parts[0] * 3600 + +parts[1] * 60 + parseFloat(parts[2]);
      return +parts[0] * 60 + parseFloat(parts[1]);
    };

    // VTT 큐 파싱 — 큐 ID(숫자/문자열)는 무조건 제외, timestamp 이후 텍스트만 추출
    const cues = vttContent
      .replace(/^WEBVTT[^\n]*/m, '')
      .trim()
      .split(/\n\n+/)
      .flatMap((block) => {
        const lines = block.trim().split(/\r?\n/).filter((l) => l.trim());
        const timeIdx = lines.findIndex((l) => l.includes('-->'));
        if (timeIdx === -1) return [];
        const [startStr, endStr] = lines[timeIdx].split(' --> ');
        const text = lines.slice(timeIdx + 1).join(' ').trim(); // timestamp 이후만
        if (!text) return [];
        return [{ start: toSec(startStr), end: toSec(endStr), text }];
      });

    // 각 큐 텍스트를 maxChars 기준으로 세분화 (단어/문장 단위 VTT 모두 처리)
    const chunks: { text: string; start: number; end: number }[] = [];
    for (const cue of cues) {
      const words = cue.text.split(/\s+/).filter(Boolean);
      const subGroups: string[] = [];
      let cur = '';
      for (const w of words) {
        if (cur && (cur + w).length > maxChars) {
          subGroups.push(cur.trim());
          cur = w + ' ';
        } else {
          cur += w + ' ';
        }
      }
      if (cur.trim()) subGroups.push(cur.trim());

      const step = (cue.end - cue.start) / subGroups.length;
      subGroups.forEach((text, i) => {
        chunks.push({
          text,
          start: cue.start + i * step,
          end: cue.start + (i + 1) * step,
        });
      });
    }
    return chunks;
  }

  private getAudioDuration(audioPath: string): Promise<number> {
    return new Promise((resolve, reject) => {
      ffmpeg.ffprobe(audioPath, (err, metadata) => {
        if (err) reject(err);
        else resolve(metadata.format.duration ?? 55);
      });
    });
  }

  private cleanup(files: string[]): void {
    for (const f of files) {
      try { fs.unlinkSync(f); } catch { /* ignore */ }
    }
  }
}
