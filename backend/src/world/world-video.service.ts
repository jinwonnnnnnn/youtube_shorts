import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import sharp from 'sharp';
import { FootageService } from '../footage/footage.service';
import { VideoService } from '../video/video.service';
import { overlaySvg, planSceneDurations, type WorldStory } from './world-plan';

// 2번 채널 영상 조립 — 장면별 Pexels 실사 클립(움직이는 영상)을 이어 붙이고 제목·자막 오버레이 + 내레이션·배경음악
// (1번 채널의 "footage에서 정지 프레임 추출" 방식과 달리 실제 움직임을 유지 — 해외 영상 채널의 핵심)
// ⚠️ Fly 머신 512MB — 12/01 첫 실행에서 1080×1920 합성 중 ffmpeg OOM kill → 720×1280 + 스레드·lookahead 제한
const OUT_W = 720, OUT_H = 1280;
// 로컬 측정: 4K 원본 디코딩 530MB → 입력 -threads 1로 200MB, 최종 합성 196MB
const X264 = ['-c:v', 'libx264', '-preset', 'veryfast', '-threads', '1', '-x264-params', 'rc-lookahead=10:ref=2', '-pix_fmt', 'yuv420p'];
@Injectable()
export class WorldVideoService {
  private readonly logger = new Logger(WorldVideoService.name);
  private readonly outputDir: string;

  constructor(
    config: ConfigService,
    private readonly footage: FootageService,
    private readonly video: VideoService,
  ) {
    this.outputDir = config.get('VIDEO_OUTPUT_DIR', './generated/videos');
    fs.mkdirSync(this.outputDir, { recursive: true });
  }

  async assemble(opts: { story: WorldStory; audioPath: string; vttPath: string; uploadId: string; musicPath?: string }): Promise<string> {
    const { story, audioPath, vttPath, uploadId, musicPath } = opts;
    const dir = this.outputDir;
    const out = path.join(dir, `${uploadId}.mp4`);
    const temps: string[] = [vttPath];
    const duration = await this.video.getAudioDuration(audioPath);

    try {
      // 1. 장면별 클립 다운로드 + 720×1280·30fps로 정규화 (길이 = 장면 길이, 짧으면 반복)
      const durs = planSceneDurations(duration, story.scenes.length);
      const used = new Set<string>();
      const segs: string[] = [];
      let prev: string | null = null;
      for (let i = 0; i < durs.length; i++) {
        const raw = path.join(dir, `${uploadId}_w_raw_${i}.mp4`);
        const seg = path.join(dir, `${uploadId}_w_seg_${i}.mp4`);
        temps.push(raw, seg);
        let src: string | null = null;
        for (const q of [story.scenes[i].query, story.fallbackQuery]) {
          try {
            const c = await this.footage.downloadClip(q, durs[i], raw, used);
            used.add(c.id);
            src = c.path;
            this.logger.log(`[world] 장면 ${i + 1}/${durs.length} "${q}" ${c.duration}s`);
            break;
          } catch (e) {
            this.logger.warn(`[world] 장면 ${i + 1} "${q}" 실패: ${e instanceof Error ? e.message : e}`);
          }
        }
        src = src ?? prev;
        if (!src) throw new Error(`장면 ${i + 1} 영상 없음 (검색 실패)`);
        await this.ffmpeg([
          '-y', '-threads', '1', '-stream_loop', '-1', '-i', src, '-t', durs[i].toFixed(2),
          '-vf', `scale=${OUT_W}:${OUT_H}:force_original_aspect_ratio=increase,crop=${OUT_W}:${OUT_H},fps=30,setsar=1`,
          '-an', ...X264, '-crf', '22', seg,
        ]);
        segs.push(seg);
        prev = src;
      }

      // 2. 클립 이어 붙이기 (같은 인코딩 → 재인코딩 없이 copy)
      const segList = path.join(dir, `${uploadId}_w_segs.txt`);
      const base = path.join(dir, `${uploadId}_w_base.mp4`);
      temps.push(segList, base);
      fs.writeFileSync(segList, segs.map((s) => `file '${path.resolve(s).replace(/'/g, "'\\''")}'`).join('\n'));
      await this.ffmpeg(['-y', '-f', 'concat', '-safe', '0', '-i', segList, '-c', 'copy', base]);

      // 3. 자막 오버레이 PNG (투명) — 제목 고정 + 문장 단위 자막
      const script = story.script;
      const chunks = this.video.buildChunksFromScript(script, fs.readFileSync(vttPath, 'utf8'), duration);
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

      // 4. 합성: 실사 영상 + 오버레이 + 내레이션(+배경음악)
      const args = ['-y', '-threads', '1', '-i', base, '-f', 'concat', '-safe', '0', '-i', ovList, '-i', audioPath];
      const hasMusic = !!musicPath && fs.existsSync(musicPath);
      if (hasMusic) args.push('-stream_loop', '-1', '-i', musicPath!);
      const vf = '[1:v]format=rgba[ov];[0:v][ov]overlay=0:0:eof_action=repeat,format=yuv420p[v]';
      const af = hasMusic
        ? ';[2:a]volume=1.0[voice];[3:a]volume=0.10[music];[voice][music]amix=inputs=2:duration=first:dropout_transition=2[a]'
        : '';
      args.push('-filter_complex', vf + af, '-map', '[v]', '-map', hasMusic ? '[a]' : '2:a',
        '-t', duration.toFixed(2), ...X264, '-crf', '21',
        '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', out);
      await this.ffmpeg(args);
      this.logger.log(`[world] 영상 조립 완료: ${out} (${duration.toFixed(1)}s, 장면 ${segs.length}개)`);
      return out;
    } finally {
      this.video.cleanup(temps);
    }
  }

  private ffmpeg(args: string[]): Promise<void> {
    return new Promise((resolve, reject) => {
      const proc = spawn('ffmpeg', ['-loglevel', 'error', ...args]);
      const err: string[] = [];
      proc.stderr.on('data', (d: Buffer) => err.push(d.toString()));
      proc.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`FFmpeg 오류 (${code}): ${err.join('').slice(-300)}`))));
      proc.on('error', reject);
    });
  }
}
