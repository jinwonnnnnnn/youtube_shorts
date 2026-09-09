import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as path from 'path';
import * as https from 'https';
import * as http from 'http';

// CC BY 3.0 — Kevin MacLeod (incompetech.com). 영상 설명에 "Music by Kevin MacLeod" 자동 포함.
const BUILTIN_TRACKS: Record<string, string[]> = {
  'Funny Stories': [
    'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Carefree.mp3',
    'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Marty%20Gots%20a%20Plan.mp3',
    'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Monkeys%20Spinning%20Monkeys.mp3',
  ],
  '이거누구잘못임?': [
    'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Fluidscape.mp3',
    'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Relaxing%20Piano%20Music.mp3',
    'https://incompetech.com/music/royalty-free/mp3-royaltyfree/At%20Rest.mp3',
  ],
  '유익한영상': [
    'https://incompetech.com/music/royalty-free/mp3-royaltyfree/At%20Rest.mp3',
    'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Fluidscape.mp3',
    'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Gymnopedie%20No%201.mp3',
  ],
};

const CATEGORY_MOOD: Record<string, string> = {
  'Funny Stories': 'upbeat',
  '이거누구잘못임?': 'piano',
  '유익한영상': 'corporate',
};

const musicCache = new Map<string, string>();

@Injectable()
export class MusicService {
  private readonly logger = new Logger(MusicService.name);
  private readonly cacheDir: string;
  private readonly pixabayKey: string | null;

  constructor(private readonly config: ConfigService) {
    this.cacheDir = (config.get('AUDIO_OUTPUT_DIR') ?? './generated/audio') + '/music_cache';
    fs.mkdirSync(this.cacheDir, { recursive: true });
    this.pixabayKey = config.get('PIXABAY_API_KEY') ?? null;
  }

  async getMusicPath(category: string, minDuration: number): Promise<string | null> {
    const cacheKey = `${category}_${Math.floor(minDuration / 10) * 10}`;
    if (musicCache.has(cacheKey)) {
      const cached = musicCache.get(cacheKey)!;
      if (fs.existsSync(cached)) return cached;
    }

    // 1차: Pixabay API 시도
    if (this.pixabayKey) {
      try {
        const track = await this.fetchPixabayTrack(category, minDuration);
        if (track) {
          const localPath = path.join(this.cacheDir, `pixabay_${Date.now()}.mp3`);
          await this.downloadFile(track.url, localPath);
          musicCache.set(cacheKey, localPath);
          this.logger.log(`배경음악 (Pixabay): ${track.title}`);
          return localPath;
        }
      } catch (err) {
        this.logger.warn(`Pixabay 음악 실패, 내장 트랙으로 전환: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // 2차: 내장 CC0 트랙
    return this.getBuiltinTrack(category, cacheKey);
  }

  private async getBuiltinTrack(category: string, cacheKey: string): Promise<string | null> {
    const tracks = BUILTIN_TRACKS[category] ?? BUILTIN_TRACKS['Funny Stories'];
    const url = tracks[Math.floor(Math.random() * tracks.length)];
    const trackName = decodeURIComponent(path.basename(url));

    try {
      const localPath = path.join(this.cacheDir, `builtin_${Buffer.from(url).toString('base64').slice(0, 16)}.mp3`);
      if (fs.existsSync(localPath) && fs.statSync(localPath).size > 10000) {
        musicCache.set(cacheKey, localPath);
        return localPath;
      }
      await this.downloadFile(url, localPath);
      musicCache.set(cacheKey, localPath);
      this.logger.log(`배경음악 (Kevin MacLeod): ${trackName}`);
      return localPath;
    } catch (err) {
      this.logger.warn(`내장 트랙 다운로드 실패 (${trackName}): ${err instanceof Error ? err.message : String(err)}`);
      return null;
    }
  }

  private async fetchPixabayTrack(category: string, minDuration: number): Promise<{ url: string; title: string } | null> {
    const mood = CATEGORY_MOOD[category] ?? 'corporate';
    return new Promise((resolve, reject) => {
      const params = new URLSearchParams({
        key: this.pixabayKey!,
        q: mood + ' background music',
        safesearch: 'true',
        per_page: '5',
      });
      // Pixabay Image API를 통해 오디오 태그 영상 검색 (음악 직접 API는 미공개)
      // audio_url이 없으면 내장 트랙으로 폴백
      const url = `https://pixabay.com/api/?${params}`;
      https.get(url, (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (d: Buffer) => chunks.push(d));
        res.on('end', () => {
          try {
            const data = JSON.parse(Buffer.concat(chunks).toString()) as {
              hits?: { audio_url?: string; title?: string; pageURL?: string }[];
            };
            const hit = (data.hits ?? []).find((h) => h.audio_url);
            if (hit?.audio_url) resolve({ url: hit.audio_url, title: hit.title ?? '' });
            else resolve(null);
          } catch { resolve(null); }
        });
        res.on('error', reject);
      }).on('error', reject);
    });
  }

  private downloadFile(url: string, dest: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const file = fs.createWriteStream(dest);
      const get = url.startsWith('https') ? https.get : http.get;
      const req = get(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }, (res) => {
        if (res.statusCode === 301 || res.statusCode === 302) {
          file.close();
          try { fs.unlinkSync(dest); } catch { /* ignore */ }
          this.downloadFile(res.headers.location!, dest).then(resolve).catch(reject);
          return;
        }
        if (res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode}`));
          return;
        }
        res.pipe(file);
        file.on('finish', () => file.close(() => resolve()));
        file.on('error', reject);
      });
      req.on('error', reject);
    });
  }
}
