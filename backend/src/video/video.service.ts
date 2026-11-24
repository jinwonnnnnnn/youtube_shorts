import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { spawn } from 'child_process';
import * as ffmpeg from 'fluent-ffmpeg';
import * as fs from 'fs';
import * as path from 'path';
import { ImageService, STORY_CATEGORIES } from './image.service';
import { FootageService } from '../footage/footage.service';
import { IllustrationService } from '../illustration/illustration.service';

export interface VideoAssembleOptions {
  audioPath: string;
  vttPath: string;
  title: string;
  category: string;
  uploadId: string;
  pexelsQuery?: string;
  script?: string; // Claude 원본 스크립트 — VTT 텍스트 대신 사용 (공백 보장)
  musicPath?: string;
  scenePrompts?: string[]; // AI 일러스트용 장면별 영어 프롬프트
}

@Injectable()
export class VideoService {
  private readonly logger = new Logger(VideoService.name);
  private readonly outputDir: string;

  constructor(
    private readonly config: ConfigService,
    private readonly imageService: ImageService,
    private readonly footage: FootageService,
    private readonly illustration: IllustrationService,
  ) {
    this.outputDir = config.get('VIDEO_OUTPUT_DIR', './generated/videos');
    fs.mkdirSync(this.outputDir, { recursive: true });
  }

  // 직전 assemble에서 실제 사용한 비주얼 (일러스트 스타일 / pexels / dark-theme 폴백) — 업로드 기록·실험 비교용
  lastVisualStyle = 'unknown';

  async assemble(options: VideoAssembleOptions): Promise<string> {
    const { audioPath, vttPath, title, category, uploadId, pexelsQuery, script, musicPath, scenePrompts } = options;
    const outputPath = path.join(this.outputDir, `${uploadId}.mp4`);
    const audioDuration = await this.getAudioDuration(audioPath);
    const vttContent = fs.readFileSync(vttPath, 'utf8');
    // script 있으면 스크립트 텍스트(공백 보장) + VTT 타이밍 사용, 없으면 VTT 텍스트 사용
    const subtitleChunks = script
      ? this.buildChunksFromScript(script, vttContent, audioDuration)
      : this.parseVttToChunks(vttContent);

    let footagePath: string | null = null;

    // 1. 스토리 카테고리는 텍스트 중심 스타일 — Pexels 불필요
    const isStoryCategory = STORY_CATEGORIES.includes(category);

    if (pexelsQuery && !isStoryCategory) {
      try {
        this.logger.log(`Pexels 영상 소재 다운로드 중... (query: ${pexelsQuery})`);
        footagePath = await this.footage.downloadFootage(pexelsQuery, audioDuration + 10, this.outputDir, uploadId);
        this.logger.log('Pexels 영상 다운로드 완료');
      } catch (err) {
        this.logger.warn(`Pexels 다운로드 실패, 정적 배경으로 폴백: ${err instanceof Error ? err.message : String(err)}`);
        footagePath = null;
      }
    } else if (isStoryCategory) {
      this.logger.log(`[${category}] 스토리 스타일 — 텍스트 중심 배경 사용`);
    }

    let frames: { framePath: string; start: number; end: number }[];
    const extractedBgFrames: string[] = [];

    // 2z. AI 일러스트 배경 (스토리 카테고리 + OpenAI 키 + 장면 프롬프트 존재 시)
    const illStyle = this.illustration.pickStyle(); // 영상 내 컷은 모두 같은 그림체
    const illustrations = isStoryCategory && this.illustration.enabled && scenePrompts && scenePrompts.length > 0
      ? await this.generateIllustrations(scenePrompts, uploadId, illStyle)
      : [];

    this.lastVisualStyle = illustrations.length > 0 ? illStyle : footagePath ? 'pexels' : 'dark-theme';
    if (illustrations.length > 0) {
      this.logger.log(`AI 일러스트 ${illustrations.length}개 기반 프레임 생성 중...`);
      extractedBgFrames.push(...illustrations);
      const allFrames: { framePath: string; start: number; end: number; isHook?: boolean }[] = [];
      const sceneOf = (t: number) =>
        Math.min(illustrations.length - 1, Math.floor((t / audioDuration) * illustrations.length));

      // 훅 프레임 (첫 일러스트)
      const hookPath = path.join(this.outputDir, `${uploadId}_hook.png`);
      await this.imageService.generateIllustratedFrame(illustrations[0], title, category, title, 0, true, hookPath);
      allFrames.push({ framePath: hookPath, start: 0, end: 1.8, isHook: true });

      for (let i = 0; i < subtitleChunks.length; i++) {
        const chunk = subtitleChunks[i];
        const mid = (chunk.start + chunk.end) / 2;
        const bg = illustrations[sceneOf(mid)];
        const framePath = path.join(this.outputDir, `${uploadId}_sub_${String(i).padStart(4, '0')}.png`);
        await this.imageService.generateIllustratedFrame(bg, chunk.text, category, title, chunk.end / audioDuration, false, framePath);
        allFrames.push({ framePath, start: chunk.start, end: chunk.end });
      }
      this.logger.log(`총 ${allFrames.length}개 프레임 생성 완료 (AI 일러스트 배경)`);
      frames = allFrames;
    } else if (footagePath) {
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
      await this.runFfmpeg(concatListPath, audioPath, outputPath, musicPath);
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

  private runFfmpeg(concatListPath: string, audioPath: string, outputPath: string, musicPath?: string): Promise<void> {
    const args: string[] = ['-y'];

    args.push('-f', 'concat', '-safe', '0', '-i', path.resolve(concatListPath));
    args.push('-i', path.resolve(audioPath));

    if (musicPath && fs.existsSync(musicPath)) {
      args.push('-stream_loop', '-1', '-i', path.resolve(musicPath));
      args.push(
        '-filter_complex',
        '[1:a]volume=1.0[voice];[2:a]volume=0.12,afade=t=out:st=0:d=3[music];[voice][music]amix=inputs=2:duration=first:dropout_transition=2[aout]',
        '-map', '0:v',
        '-map', '[aout]',
      );
    } else {
      args.push('-map', '0:v', '-map', '1:a');
    }

    args.push(
      '-c:v', 'libx264',
      '-preset', 'fast',
      '-crf', '20',
      '-c:a', 'aac',
      '-b:a', '128k',
      '-shortest',
      '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart',
      path.resolve(outputPath),
    );

    return new Promise((resolve, reject) => {
      this.logger.log(`FFmpeg 실행 (음악: ${musicPath ? 'O' : 'X'})`);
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

  /**
   * Claude 스크립트(공백 있음) + VTT 타이밍을 결합해 자막 청크 생성.
   * edge-tts 한국어 VTT는 공백 없이 전체 문장을 단일 큐에 넣기 때문에
   * VTT 텍스트 대신 원본 스크립트를 사용해 띄어쓰기를 보장한다.
   */
  private buildChunksFromScript(
    script: string,
    vttContent: string,
    totalDuration: number,
  ): { text: string; start: number; end: number }[] {
    const toSec = (t: string): number => {
      const parts = t.trim().split(':');
      if (parts.length === 3) return +parts[0] * 3600 + +parts[1] * 60 + parseFloat(parts[2]);
      return +parts[0] * 60 + parseFloat(parts[1]);
    };

    // VTT에서 타이밍 경계만 추출 (텍스트 무시)
    const lines = vttContent.split(/\r?\n/);
    const cueTimings: { start: number; end: number }[] = [];
    for (const line of lines) {
      if (!line.includes('-->')) continue;
      const [s, e] = line.split(' --> ');
      cueTimings.push({ start: toSec(s), end: toSec(e) });
    }

    // 스크립트를 어절(공백 기준) 단위로 분리
    // 공백이 없는 경우(Claude가 띄어쓰기 없이 생성한 경우) → 12자 단위로 강제 분리
    let words = script.split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];
    const avgWordLen = script.replace(/\s/g, '').length / words.length;
    if (words.length < 4 || avgWordLen > 15) {
      // 공백 없는 한국어 스크립트 → 12자 단위 강제 분리 (문장부호 앞에서 우선 끊기)
      const flat = script.replace(/\s+/g, '');
      words = [];
      let i = 0;
      while (i < flat.length) {
        let end = Math.min(i + 12, flat.length);
        // 12자 안에 문장부호가 있으면 거기서 끊기
        const punct = flat.slice(i, end).search(/[.!?。！？…,，]/);
        if (punct > 0) end = i + punct + 1;
        words.push(flat.slice(i, end));
        i = end;
      }
    }

    const totalScriptChars = words.reduce((s, w) => s + w.length, 0);
    const audioDur = cueTimings.length > 0 ? cueTimings[cueTimings.length - 1].end : totalDuration;

    // 각 어절에 비례 타임스탬프 부여
    const wordTimings: { word: string; start: number; end: number }[] = [];
    let charPos = 0;
    for (const word of words) {
      const startT = (charPos / totalScriptChars) * audioDur;
      const endT = ((charPos + word.length) / totalScriptChars) * audioDur;
      wordTimings.push({ word, start: startT, end: endT });
      charPos += word.length;
    }

    // 24자(=2줄×12자) 이하로 그룹핑, 문장 끝 즉시 flush
    const MAX_PHRASE = 24;
    const SENTENCE_END = /[.!?。！？…]+$/;
    const chunks: { text: string; start: number; end: number }[] = [];
    let bufWords: string[] = [];
    let bufStart = 0;
    let bufEnd = 0;

    for (const { word, start, end } of wordTimings) {
      const candidate = [...bufWords, word].join(' ');
      const isEnd = SENTENCE_END.test(word);

      if (bufWords.length > 0 && candidate.replace(/\s/g, '').length > MAX_PHRASE) {
        chunks.push({ text: bufWords.join(' '), start: bufStart, end: bufEnd });
        bufWords = [word];
        bufStart = start;
      } else {
        if (bufWords.length === 0) bufStart = start;
        bufWords.push(word);
      }
      bufEnd = end;

      if (isEnd) {
        chunks.push({ text: bufWords.join(' '), start: bufStart, end: bufEnd });
        bufWords = [];
        bufStart = 0;
      }
    }
    if (bufWords.length > 0) chunks.push({ text: bufWords.join(' '), start: bufStart, end: bufEnd });

    this.logger.log(`자막 청크 ${chunks.length}개 (스크립트 기반, 공백 보장)`);
    return chunks;
  }

  private parseVttToChunks(vttContent: string): { text: string; start: number; end: number }[] {
    const toSec = (t: string): number => {
      const parts = t.trim().split(':');
      if (parts.length === 3) return +parts[0] * 3600 + +parts[1] * 60 + parseFloat(parts[2]);
      return +parts[0] * 60 + parseFloat(parts[1]);
    };

    // edge-tts VTT는 큐 사이 빈 줄 없음 → \n\n+ split 실패 → line-by-line 파싱
    const lines = vttContent.split(/\r?\n/);
    const rawCues: { start: number; end: number; text: string }[] = [];

    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].includes('-->')) continue;
      const [startStr, endStr] = lines[i].split(' --> ');
      const textLines: string[] = [];
      for (let j = i + 1; j < lines.length; j++) {
        const next = lines[j].trim();
        if (!next || next.includes('-->') || /^\d+$/.test(next)) break;
        textLines.push(next);
      }
      // <v Voice>, </v> 등 HTML 태그 제거 + 한글-숫자/영어 경계 공백 보정 (edge-tts 붙여쓰기 대응)
      const rawText = textLines.join(' ').replace(/<[^>]+>/g, '').trim();
      const text = rawText
        .replace(/([가-힣])(\d)/g, '$1 $2')
        .replace(/(\d)([가-힣])/g, '$1 $2')
        .replace(/([가-힣])([A-Za-z])/g, '$1 $2')
        .replace(/([A-Za-z])([가-힣])/g, '$1 $2')
        .replace(/\s+/g, ' ')
        .trim();
      if (text) rawCues.push({ start: toSec(startStr), end: toSec(endStr), text });
    }

    // 인접 큐들을 문장 단위로 묶기 (2줄 × 12자 = 24자 이내)
    const SENTENCE_END = /[.!?。！？…]+$/;
    const MAX_PHRASE = 24;

    const chunks: { text: string; start: number; end: number }[] = [];
    let buf = '';
    let bufStart = 0;
    let bufEnd = 0;

    for (const cue of rawCues) {
      const candidate = buf ? buf + ' ' + cue.text : cue.text;
      const isEnd = SENTENCE_END.test(cue.text);

      if (buf && candidate.replace(/\s/g, '').length > MAX_PHRASE) {
        // 현재 버퍼 먼저 flush
        chunks.push({ text: buf.trim(), start: bufStart, end: bufEnd });
        buf = cue.text;
        bufStart = cue.start;
      } else {
        buf = candidate;
        if (!bufStart) bufStart = cue.start;
      }
      bufEnd = cue.end;

      // 문장 끝 → 즉시 flush
      if (isEnd) {
        chunks.push({ text: buf.trim(), start: bufStart, end: bufEnd });
        buf = '';
        bufStart = 0;
        bufEnd = 0;
      }
    }
    if (buf.trim()) chunks.push({ text: buf.trim(), start: bufStart, end: bufEnd });

    return chunks;
  }

  /**
   * 장면 프롬프트 배열 → 일러스트 PNG 병렬 생성.
   * 하나라도 실패하면 [] 반환 → 호출부에서 다크 테마로 폴백 (일관성 유지).
   */
  private async generateIllustrations(scenePrompts: string[], uploadId: string, style: string): Promise<string[]> {
    try {
      const results = await Promise.all(
        scenePrompts.map((prompt, i) => {
          const out = path.join(this.outputDir, `${uploadId}_ill_${i}.png`);
          return this.illustration.generate(prompt, out, style);
        }),
      );
      return results;
    } catch (e) {
      this.logger.warn(`AI 일러스트 생성 실패, 다크 테마로 폴백: ${e instanceof Error ? e.message : String(e)}`);
      return [];
    }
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
