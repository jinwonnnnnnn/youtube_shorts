import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import sharp from 'sharp';
import { VideoService } from '../video/video.service';
import { overlaySvg, type WorldStory } from './world-plan';

// 2번 채널 영상 조립 — 커먼즈 실제 영상 1개를 가운데(가로 영상은 확대·좌우 크롭), 같은 영상을 흐리게 배경으로,
// 위 제목·아래 자막 + 내레이션·배경음악. 영상이 대본보다 짧으면 반복.
// ⚠️ Fly 머신 512MB — 12/01 1080×1920 합성 OOM → 720×1280, ffmpeg 스레드 1 (로컬 측정 최종 합성 ~200MB)
const OUT_W = 720, OUT_H = 1280;
const FG_H = 560; // 가로 영상 표시 높이 (제목·자막 사이)
const X264 = ['-c:v', 'libx264', '-preset', 'veryfast', '-threads', '1', '-x264-params', 'rc-lookahead=10:ref=2', '-pix_fmt', 'yuv420p'];
const UA = 'AroundWorldShortsBot/1.0 (+https://youtube-shorts-jw.fly.dev)';

// 커먼즈 원본이 4K일 수 있어 720p 트랜스코드본 우선 (메모리·다운로드 절약), 없으면 원본
export function commonsVariants(url: string): string[] {
  const m = url.match(/^(https:\/\/upload\.wikimedia\.org\/wikipedia\/commons)\/(.+\/)([^/]+)$/);
  if (!m) return [url];
  const [, base, dir, name] = m;
  return [`${base}/transcoded/${dir}${name}/${name}.720p.vp9.webm`, `${base}/transcoded/${dir}${name}/${name}.720p.webm`, url];
}

@Injectable()
export class WorldVideoService {
  private readonly logger = new Logger(WorldVideoService.name);
  private readonly outputDir: string;

  constructor(config: ConfigService, private readonly video: VideoService) {
    this.outputDir = config.get('VIDEO_OUTPUT_DIR', './generated/videos');
    fs.mkdirSync(this.outputDir, { recursive: true });
  }

  async assemble(opts: { story: WorldStory; audioPath: string; vttPath: string; uploadId: string; musicPath?: string }): Promise<string> {
    const { story, audioPath, vttPath, uploadId, musicPath } = opts;
    const dir = this.outputDir;
    const out = path.join(dir, `${uploadId}.mp4`);
    const clipPath = path.join(dir, `${uploadId}_w_clip`);
    const temps: string[] = [vttPath, clipPath];
    const duration = await this.video.getAudioDuration(audioPath);
    const { clip } = story;

    try {
      // 1. 영상 다운로드 (720p 트랜스코드 우선)
      let ok = false;
      for (const u of commonsVariants(clip.url)) {
        try { await this.download(u, clipPath); ok = true; this.logger.log(`[world] 영상 다운로드: ${u.split('/').pop()}`); break; }
        catch (e) { this.logger.warn(`[world] 다운로드 실패 ${u.split('/').pop()}: ${e instanceof Error ? e.message : e}`); }
      }
      if (!ok) throw new Error(`커먼즈 영상 다운로드 실패: ${clip.title}`);

      // 2. 자막 오버레이 PNG (투명) — 제목 고정 + 문장 단위 자막
      const chunks = this.video.buildChunksFromScript(story.script, fs.readFileSync(vttPath, 'utf8'), duration);
      const frames: { framePath: string; start: number; end: number }[] = [];
      const render = async (caption: string, progress: number, file: string) => {
        await sharp(Buffer.from(overlaySvg({ title: story.title, caption, progress }))).resize(OUT_W, OUT_H).png().toFile(file);
        temps.push(file);
      };
      for (let i = 0; i < chunks.length; i++) {
        const f = path.join(dir, `${uploadId}_w_ov_${String(i).padStart(4, '0')}.png`);
        await render(chunks[i].text, chunks[i].end / duration, f);
        frames.push({ framePath: f, start: chunks[i].start, end: chunks[i].end });
      }
      if (!frames.length) {
        const f = path.join(dir, `${uploadId}_w_ov_only.png`);
        await render('', 1, f);
        frames.push({ framePath: f, start: 0, end: duration });
      }
      const ovList = path.join(dir, `${uploadId}_w_ov.txt`);
      temps.push(ovList);
      await this.video.buildConcatList(frames, ovList, duration);

      // 3. 합성 — 영상이 대본보다 길면 앞 2초는 건너뜀(타이틀 카드·흔들림 회피), 짧으면 반복
      const start = clip.duration > duration + 4 ? 2 : 0;
      const landscape = clip.width >= clip.height;
      const fg = landscape
        ? `scale=-2:${FG_H},crop='min(iw,${OUT_W})':${FG_H}`
        : `scale=${OUT_W}:${OUT_H}:force_original_aspect_ratio=decrease`;
      const vf =
        `[0:v]fps=30,setsar=1,split=2[s1][s2];` +
        `[s1]scale=90:160:force_original_aspect_ratio=increase,crop=90:160,boxblur=4:1,scale=${OUT_W}:${OUT_H},eq=brightness=-0.12[bg];` +
        `[s2]${fg}[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2[base];` +
        `[1:v]format=rgba[ov];[base][ov]overlay=0:0:eof_action=repeat,format=yuv420p[v]`;
      const args = ['-y', '-threads', '1', '-ss', String(start), '-stream_loop', '-1', '-i', clipPath,
        '-f', 'concat', '-safe', '0', '-i', ovList, '-i', audioPath];
      const hasMusic = !!musicPath && fs.existsSync(musicPath);
      if (hasMusic) args.push('-stream_loop', '-1', '-i', musicPath!);
      const af = hasMusic
        ? ';[2:a]volume=1.0[voice];[3:a]volume=0.10[music];[voice][music]amix=inputs=2:duration=first:dropout_transition=2[a]'
        : '';
      args.push('-filter_complex', vf + af, '-map', '[v]', '-map', hasMusic ? '[a]' : '2:a',
        '-t', duration.toFixed(2), ...X264, '-crf', '21', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', out);
      await this.ffmpeg(args);
      this.logger.log(`[world] 영상 조립 완료: ${out} (${duration.toFixed(1)}s, 원본 ${clip.duration}s${clip.duration < duration ? ' 반복' : ''})`);
      return out;
    } finally {
      this.video.cleanup(temps);
    }
  }

  private async download(url: string, dest: string): Promise<void> {
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    await pipeline(Readable.fromWeb(res.body as any), fs.createWriteStream(dest));
    if (fs.statSync(dest).size < 10_000) throw new Error('파일 너무 작음');
  }

  private ffmpeg(args: string[]): Promise<void> {
    return new Promise((resolve, reject) => {
      const proc = spawn('ffmpeg', ['-loglevel', 'error', ...args]);
      const err: string[] = [];
      proc.stderr.on('data', (d: Buffer) => err.push(d.toString()));
      proc.on('close', (code, signal) =>
        code === 0 ? resolve() : reject(new Error(`FFmpeg 오류 (${code ?? signal}${signal === 'SIGKILL' ? ' — 메모리 부족 가능' : ''}): ${err.join('').slice(-300)}`)));
      proc.on('error', reject);
    });
  }
}
