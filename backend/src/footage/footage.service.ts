import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { spawn } from 'child_process';
import * as fs from 'fs';
import * as https from 'https';
import * as http from 'http';
import * as path from 'path';

@Injectable()
export class FootageService {
  private readonly logger = new Logger(FootageService.name);

  constructor(private readonly config: ConfigService) {}

  async downloadFootage(query: string, targetDurationSecs: number, outputDir: string, uploadId: string): Promise<string> {
    const apiKey = this.config.get<string>('PEXELS_API_KEY');
    if (!apiKey) throw new Error('PEXELS_API_KEY not configured');

    const videos = await this.searchPexels(query, apiKey);
    if (videos.length === 0) throw new Error(`Pexels 검색 결과 없음: ${query}`);

    const clipPaths: string[] = [];
    let totalDuration = 0;

    for (const video of videos) {
      if (totalDuration >= targetDurationSecs || clipPaths.length >= 3) break;
      const clipPath = path.join(outputDir, `${uploadId}_clip_${clipPaths.length}.mp4`);
      await this.downloadFile(video.url, clipPath);
      clipPaths.push(clipPath);
      totalDuration += video.duration;
      this.logger.log(`클립 다운로드: ${video.duration}s (누적: ${totalDuration}s)`);
    }

    const footagePath = path.join(outputDir, `${uploadId}_footage.mp4`);
    await this.concatAndScale(clipPaths, footagePath);

    for (const p of clipPaths) {
      try { fs.unlinkSync(p); } catch { /* ignore */ }
    }

    return footagePath;
  }

  // 2번 채널용: 검색어당 세로 클립 1개 다운로드 (minSec 이상 길이 우선, 이미 쓴 영상 id 제외)
  async downloadClip(query: string, minSec: number, outPath: string, exclude: Set<string> = new Set()): Promise<{ path: string; duration: number; id: string }> {
    const apiKey = this.config.get<string>('PEXELS_API_KEY');
    if (!apiKey) throw new Error('PEXELS_API_KEY not configured');
    const videos = (await this.searchPexels(query, apiKey)).filter((v) => !exclude.has(v.id));
    if (!videos.length) throw new Error(`Pexels 검색 결과 없음: ${query}`);
    const pick = videos.find((v) => v.duration >= minSec) ?? [...videos].sort((a, b) => b.duration - a.duration)[0];
    await this.downloadFile(pick.url, outPath);
    return { path: outPath, duration: pick.duration, id: pick.id };
  }

  async extractFrameAt(videoPath: string, timeSec: number, outputPng: string): Promise<void> {
    const tryExtract = (t: number) =>
      new Promise<void>((resolve, reject) => {
        const proc = spawn('ffmpeg', [
          '-y', '-ss', String(Math.max(0, t)), '-i', videoPath,
          '-vframes', '1', '-q:v', '2', outputPng,
        ]);
        proc.on('close', (code) => {
          if (code !== 0) return reject(new Error(`프레임 추출 실패 at ${t}s`));
          const stat = fs.existsSync(outputPng) && fs.statSync(outputPng).size > 0;
          stat ? resolve() : reject(new Error(`프레임 파일 미생성 at ${t}s`));
        });
        proc.on('error', reject);
      });

    try {
      await tryExtract(timeSec);
    } catch {
      // fallback to first frame
      await tryExtract(0);
    }
  }

  private async searchPexels(query: string, apiKey: string): Promise<{ url: string; duration: number; id: string }[]> {
    const url = `https://api.pexels.com/videos/search?query=${encodeURIComponent(query)}&per_page=15&orientation=portrait&size=medium`;
    const data = await this.fetchJson(url, { Authorization: apiKey }) as Record<string, unknown>;
    const videos = (data.videos as unknown[]) ?? [];

    return videos
      .filter((v: unknown) => {
        const vid = v as Record<string, unknown>;
        return typeof vid.duration === 'number' && vid.duration >= 5 && vid.duration <= 90;
      })
      .map((v: unknown) => {
        const vid = v as Record<string, unknown>;
        const files = (vid.video_files as Record<string, unknown>[]) ?? [];
        // 세로 + 높이 1920 이하 우선 (4K 디코딩은 512MB 머신에서 OOM 위험 — 12/01)
        const file =
          files.find((f) => f.quality === 'hd' && Number(f.height) > Number(f.width) && Number(f.height) <= 1920) ??
          files.find((f) => f.quality === 'hd' && Number(f.height) > Number(f.width)) ??
          files.find((f) => Number(f.height) > Number(f.width)) ??
          files[0];
        return { url: String(file?.link ?? ''), duration: vid.duration as number, id: String(vid.id ?? '') };
      })
      .filter((v) => v.url);
  }

  private fetchJson(url: string, headers: Record<string, string>): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const parsed = new URL(url);
      https.request(
        { hostname: parsed.hostname, path: parsed.pathname + parsed.search, headers },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (d: Buffer) => chunks.push(d));
          res.on('end', () => {
            try { resolve(JSON.parse(Buffer.concat(chunks).toString())); }
            catch (e) { reject(e); }
          });
        },
      ).on('error', reject).end();
    });
  }

  private downloadFile(url: string, destPath: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const file = fs.createWriteStream(destPath);
      const protocol = url.startsWith('https') ? https : http;
      const handleResponse = (res: http.IncomingMessage) => {
        if (res.statusCode === 301 || res.statusCode === 302) {
          file.close();
          try { fs.unlinkSync(destPath); } catch { /* ignore */ }
          this.downloadFile(res.headers.location!, destPath).then(resolve).catch(reject);
          return;
        }
        res.pipe(file);
        file.on('finish', () => file.close(() => resolve()));
        file.on('error', reject);
      };
      protocol.get(url, handleResponse).on('error', reject);
    });
  }

  private concatAndScale(clipPaths: string[], outputPath: string): Promise<void> {
    const listPath = outputPath + '.txt';
    const lines = clipPaths
      .map((p) => `file '${path.resolve(p).replace(/'/g, "'\\''")}'`)
      .join('\n');
    fs.writeFileSync(listPath, lines, 'utf8');

    return new Promise((resolve, reject) => {
      const proc = spawn('ffmpeg', [
        '-y', '-f', 'concat', '-safe', '0', '-i', listPath,
        '-vf', 'scale=540:960:force_original_aspect_ratio=increase,crop=540:960',
        '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '28',
        '-an', outputPath,
      ]);
      const stderr: string[] = [];
      proc.stderr.on('data', (d: Buffer) => stderr.push(d.toString()));
      proc.on('close', (code) => {
        try { fs.unlinkSync(listPath); } catch { /* ignore */ }
        if (code === 0) resolve();
        else reject(new Error(`footage concat 실패 (code ${code}): ${stderr.slice(-2).join('')}`));
      });
      proc.on('error', reject);
    });
  }
}
