import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import sharp from 'sharp';
import { VideoService } from '../video/video.service';
import { bestWindow, blurBoxesFilter, overlaySvg, parseSceneScores, placeFacts, type Box, type WorldStory } from './world-plan';
import { balanceLines } from '../video/caption-split';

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

  // localClip: 이미 받아둔 영상(허락받은 URL 등록 경로) — 있으면 커먼즈 다운로드 생략
  async assemble(opts: { story: WorldStory; audioPath: string; vttPath: string; uploadId: string; musicPath?: string; localClip?: string; blurBoxes?: Box[]; place?: string; facts?: string[] }): Promise<string> {
    const { story, audioPath, vttPath, uploadId, musicPath, localClip, blurBoxes = [], place = '', facts = [] } = opts;
    const dir = this.outputDir;
    const out = path.join(dir, `${uploadId}.mp4`);
    const clipPath = localClip ?? path.join(dir, `${uploadId}_w_clip`);
    const temps: string[] = [vttPath, clipPath];
    const duration = await this.video.getAudioDuration(audioPath);
    const { clip } = story;

    try {
      // 1. 영상 다운로드 (720p 트랜스코드 우선)
      let ok = !!localClip && fs.existsSync(localClip);
      for (const u of ok ? [] : commonsVariants(clip.url)) {
        try { await this.download(u, clipPath); ok = true; this.logger.log(`[world] 영상 다운로드: ${u.split('/').pop()}`); break; }
        catch (e) { this.logger.warn(`[world] 다운로드 실패 ${u.split('/').pop()}: ${e instanceof Error ? e.message : e}`); }
      }
      if (!ok) throw new Error(`커먼즈 영상 다운로드 실패: ${clip.title}`);

      // 2. 자막 오버레이 PNG (투명) — 제목 고정 + 문장 단위 자막
      const chunks = this.video.buildChunksFromScript(story.script, fs.readFileSync(vttPath, 'utf8'), duration);
      const frames: { framePath: string; start: number; end: number }[] = [];
      const factAt = placeFacts(chunks, duration, facts);
      const render = async (caption: string, progress: number, file: string, fact?: string) => {
        await sharp(Buffer.from(overlaySvg({ title: balanceLines(story.title, 13), caption: balanceLines(caption, 15), progress, place, fact }))).resize(OUT_W, OUT_H).png().toFile(file);
        temps.push(file);
      };
      for (let i = 0; i < chunks.length; i++) {
        const f = path.join(dir, `${uploadId}_w_ov_${String(i).padStart(4, '0')}.png`);
        await render(chunks[i].text, chunks[i].end / duration, f, factAt.get(i));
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
      // 자막 오버레이를 먼저 30fps 투명 영상으로 렌더 — concat 이미지 목록을 바로 overlay에 넣으면
      // 일부 경우 첫 장면 이후 자막·제목이 사라짐 (12/15 로컬 재현: 단일 자막 구간에서 1초 뒤 소멸)
      const ovVideo = path.join(dir, `${uploadId}_w_ov.mov`);
      temps.push(ovVideo);
      await this.ffmpeg(['-y', '-threads', '1', '-f', 'concat', '-safe', '0', '-i', ovList, '-vf', 'fps=30,format=rgba',
        // qtrle는 720×1280 RGBA에서 ~390MB → png 코덱 ~43MB (12/22 로컬 측정, 512MB 머신)
        '-t', duration.toFixed(2), '-threads', '1', '-c:v', 'png', ovVideo]);

      // 3. 합성 — 12/15: 가장 움직임 많은 구간에서 시작(하이라이트) + 천천히 확대(펀치인, 최대 ~1.2배)
      //    영상이 대본보다 짧으면 처음부터 반복
      const scores = clip.duration > duration + 2 ? await this.sceneScores(clipPath).catch(() => []) : [];
      const start = scores.length ? bestWindow(scores, clip.duration, duration) : clip.duration > duration + 4 ? 2 : 0;
      this.logger.log(`[world] 하이라이트 구간: ${start}s~${(start + duration).toFixed(1)}s (원본 ${clip.duration}s)`);
      const landscape = clip.width >= clip.height;
      // 펀치인: zoompan(출력 크기 고정)으로 초당 약 0.6%씩 최대 1.2배 — 크기가 매 프레임 바뀌면 자막 오버레이가 끊겨 zoompan 사용 (12/15 로컬 확인)
      const zp = (w: number, h: number) => `zoompan=z='min(1+0.0002*on,1.2)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${w}x${h}:fps=30`;
      const fgH = landscape ? FG_H : OUT_H;
      const fgW = landscape ? OUT_W : Math.min(OUT_W, Math.round((clip.width / Math.max(1, clip.height)) * OUT_H / 2) * 2);
      const fg = landscape
        ? `scale=-2:${FG_H},crop='min(iw,${OUT_W})':${FG_H},${zp(OUT_W, FG_H)}`
        : `scale=${fgW}:${fgH}:force_original_aspect_ratio=decrease,pad=${fgW}:${fgH}:(ow-iw)/2:(oh-ih)/2,${zp(fgW, fgH)}`;
      const vf =
        // 첫 장면 1.2초 정지 후 재생 (재가공: 훅 질문을 읽을 시간)
        `[0:v]setpts=PTS-STARTPTS,fps=30,setsar=1,tpad=start_duration=1.2:start_mode=clone,split=2[s1][s2];` +
        `[s1]scale=90:160:force_original_aspect_ratio=increase,crop=90:160,boxblur=4:1,scale=${OUT_W}:${OUT_H},eq=brightness=-0.12[bg];` +
        `${blurBoxesFilter(blurBoxes, 's2', 's2b')};[s2b]${fg}[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2[base];` +
        `[1:v]format=rgba[ov];[base][ov]overlay=0:0:eof_action=repeat,format=yuv420p[v]`;
      const args = ['-y', '-threads', '1', '-ss', String(start), '-stream_loop', '-1', '-i', clipPath,
        '-i', ovVideo, '-i', audioPath];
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

  // 허락받은 영상 URL(유튜브·틱톡·인스타 등) 다운로드 — yt-dlp, 720p 이하 mp4
  async fetchPermitted(url: string, uploadId: string): Promise<{ path: string; title: string; duration: number; width: number; height: number }> {
    const out = path.join(this.outputDir, `${uploadId}_w_src.mp4`);
    const meta = await this.run('yt-dlp', ['--no-playlist', '--no-warnings', '-f', 'bv*[height<=1280]+ba/b[height<=1280]/b',
      '--merge-output-format', 'mp4', '-o', out, '--print', 'after_move:%(title)s', url], 180_000);
    if (!fs.existsSync(out)) throw new Error('영상 다운로드 실패 (yt-dlp 결과 없음)');
    const probe = await this.run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', out], 30_000);
    const j = JSON.parse(probe);
    return { path: out, title: meta.trim().split('\n').pop() ?? '', duration: Math.round(Number(j.format?.duration ?? 0)),
      width: Number(j.streams?.[0]?.width ?? 0), height: Number(j.streams?.[0]?.height ?? 0) };
  }

  // 링크 메타데이터만 (영상은 받지 않음) — 틱톡·인스타·더우인 등, 후보 등록용
  async probe(url: string): Promise<{ title: string; description: string; uploader: string; uploaderUrl: string; views: number; thumbnail: string; duration: number; webpageUrl: string }> {
    const out = await this.run('yt-dlp', ['--no-playlist', '--no-warnings', '--skip-download', '--dump-json', url], 60_000);
    const j = JSON.parse(out.trim().split('\n').pop() ?? '{}');
    const uploader = String(j.uploader ?? j.channel ?? j.uploader_id ?? '');
    return {
      title: String(j.title ?? j.description ?? '').slice(0, 200),
      description: String(j.description ?? '').slice(0, 500),
      uploader,
      uploaderUrl: String(j.uploader_url ?? j.channel_url ?? (j.extractor_key === 'TikTok' && uploader ? `https://www.tiktok.com/@${uploader}` : url)),
      views: Number(j.view_count ?? 0),
      thumbnail: String(j.thumbnail ?? ''),
      duration: Math.round(Number(j.duration ?? 0)),
      webpageUrl: String(j.webpage_url ?? url),
    };
  }

  // 틱톡 프로필 최근 영상 목록 (로그인 불필요) — id·조회수·제목
  async listProfile(profileUrl: string, n = 10): Promise<{ url: string; views: number; title: string }[]> {
    const out = await this.run('yt-dlp', ['--flat-playlist', '--playlist-end', String(n), '--no-warnings',
      '--print', '%(webpage_url)s\t%(view_count)s\t%(title).120s', profileUrl], 90_000);
    return out.trim().split('\n').filter(Boolean).map((l) => {
      const [url, views, ...t] = l.split('\t');
      return { url, views: Number(views) || 0, title: t.join('\t') };
    }).filter((x) => /\/video\/\d+/.test(x.url));
  }

  // 장면 변화 점수 (4fps 저해상도 샘플 — 메모리·시간 절약)
  async sceneScores(file: string): Promise<{ t: number; s: number }[]> {
    const out = await this.run('ffmpeg', ['-loglevel', 'error', '-threads', '1', '-i', file,
      '-vf', "fps=4,scale=160:-2,select='gte(scene\\,0)',metadata=print:key=lavfi.scene_score:file=-", '-an', '-f', 'null', '-'], 120_000);
    return parseSceneScores(out);
  }

  // 대본 작성용 장면 프레임 (영상 전체에서 고르게 n장, 가로 512px JPEG)
  async frames(file: string, duration: number, n = 5): Promise<Buffer[]> {
    const out: Buffer[] = [];
    for (let i = 0; i < n; i++) {
      const t = Math.max(0, (duration * (i + 0.5)) / n);
      const f = `${file}_f${i}.jpg`;
      try {
        await this.ffmpeg(['-y', '-ss', t.toFixed(2), '-i', file, '-vframes', '1', '-vf', 'scale=512:-2', f]);
        out.push(fs.readFileSync(f));
      } catch { /* 일부 프레임 실패 무시 */ }
      this.video.cleanup([f]);
    }
    return out;
  }

  private run(cmd: string, args: string[], timeoutMs: number): Promise<string> {
    return new Promise((resolve, reject) => {
      const proc = spawn(cmd, args);
      const out: string[] = [], err: string[] = [];
      const timer = setTimeout(() => { proc.kill('SIGKILL'); reject(new Error(`${cmd} 시간 초과`)); }, timeoutMs);
      proc.stdout.on('data', (d: Buffer) => out.push(d.toString()));
      proc.stderr.on('data', (d: Buffer) => err.push(d.toString()));
      proc.on('close', (code) => { clearTimeout(timer); code === 0 ? resolve(out.join('')) : reject(new Error(`${cmd} 실패 (${code}): ${err.join('').slice(-300)}`)); });
      proc.on('error', (e) => { clearTimeout(timer); reject(e); });
    });
  }

  private async download(url: string, dest: string): Promise<void> {
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    await pipeline(Readable.fromWeb(res.body as any), fs.createWriteStream(dest));
    if (fs.statSync(dest).size < 10_000) throw new Error('파일 너무 작음');
  }

  private ffmpeg(args: string[]): Promise<void> {
    return new Promise((resolve, reject) => {
      if (process.env.WORLD_FFMPEG_DEBUG) this.logger.log(`ffmpeg ${args.join(' ')}`);
      const proc = spawn('ffmpeg', ['-loglevel', 'error', ...args]);
      const err: string[] = [];
      proc.stderr.on('data', (d: Buffer) => err.push(d.toString()));
      proc.on('close', (code, signal) =>
        code === 0 ? resolve() : reject(new Error(`FFmpeg 오류 (${code ?? signal}${signal === 'SIGKILL' ? ' — 메모리 부족 가능' : ''}): ${err.join('').slice(-300)}`)));
      proc.on('error', reject);
    });
  }
}
