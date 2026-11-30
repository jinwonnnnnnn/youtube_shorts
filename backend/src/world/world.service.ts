import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import * as https from 'https';
import { UploadStatus } from '@prisma/client';
import { UploadsService } from '../uploads/uploads.service';
import { YoutubeService } from '../youtube/youtube.service';
import { TtsService } from '../tts/tts.service';
import { MusicService } from '../music/music.service';
import { CHANNELS, WORLD_CATEGORY } from '../channels';
import { WorldContentService } from './world-content.service';
import { WorldVideoService } from './world-video.service';
import { creditLine } from './commons';

// 2번 채널 "어라운드월드" 파이프라인 — 해외 지식 대본 → TTS → 장면별 실사 영상 → 업로드 (channel='world')
@Injectable()
export class WorldService {
  private readonly logger = new Logger(WorldService.name);
  private running = false;

  constructor(
    private readonly config: ConfigService,
    private readonly uploads: UploadsService,
    private readonly youtube: YoutubeService,
    private readonly tts: TtsService,
    private readonly music: MusicService,
    private readonly content: WorldContentService,
    private readonly worldVideo: WorldVideoService,
  ) {}

  // 매일 19:00 KST (= 10:00 UTC) — 1번 채널(17:00)과 겹치지 않게. 끄기: fly secrets set WORLD_AUTO_UPLOAD=off
  @Cron('0 10 * * *', { timeZone: 'UTC' })
  async scheduled() {
    if (/^(0|false|off)$/i.test(this.config.get<string>('WORLD_AUTO_UPLOAD') ?? '')) return;
    await this.run();
  }

  async run(): Promise<{ success: boolean; uploadId?: string; url?: string; error?: string }> {
    if (!this.youtube.hasChannel('world')) return { success: false, error: `${CHANNELS.world.tokenEnv} 미설정` };
    if (this.running) return { success: false, error: '이미 실행 중' };
    this.running = true;
    this.logger.log('=== [world] 어라운드월드 파이프라인 시작 ===');
    let upload = await this.uploads.create({ title: '', description: '', script: '', category: WORLD_CATEGORY, tags: [], scheduledAt: new Date(), channel: 'world' });
    try {
      // 1. 대본 (이 채널에서 이미 다룬 주제 제외 — DB + 채널 실제 영상 제목)
      const [mine, onChannel] = await Promise.all([
        this.uploads.findAll({ take: 200, channel: 'world' }),
        this.youtube.getChannelVideoTitles(50, 'world'),
      ]);
      const used = [...new Set([...mine.map((u) => u.title).filter(Boolean), ...onChannel])];
      // 이미 쓴 커먼즈 영상 (sourceUrl에 원본 URL 저장)
      const usedClips = new Set(mine.map((u) => u.sourceUrl).filter((x): x is string => !!x));
      const story = await this.content.generate(used, usedClips);
      this.logger.log(`[world] 대본: "${story.title}" (${story.script.length}자, 영상 "${story.clip.title}")`);
      const description = `${story.description}\n\n${creditLine(story.clip)}`;
      upload = await this.uploads.updateStatus(upload.id, UploadStatus.SCRIPT_GENERATED, {
        title: story.title, description, script: story.script, tags: story.tags, sourceUrl: story.clip.url,
      });

      // 2. 음성
      const { audioPath, vttPath, voice } = await this.tts.synthesize(story.script, upload.id, WORLD_CATEGORY);
      upload = await this.uploads.updateStatus(upload.id, UploadStatus.AUDIO_GENERATED, { audioPath, voice });

      // 3. 영상
      const musicPath = (await this.music.getMusicPath('유익한영상', 60).catch(() => null)) ?? undefined;
      const videoPath = await this.worldVideo.assemble({ story, audioPath, vttPath, uploadId: upload.id, musicPath });
      upload = await this.uploads.updateStatus(upload.id, UploadStatus.VIDEO_ASSEMBLED, { videoPath, visualStyle: 'commons-clip' });

      // 4. 업로드 (2번 채널 토큰)
      await this.uploads.updateStatus(upload.id, UploadStatus.UPLOADING);
      const { videoId, videoUrl } = await this.youtube.upload(
        { videoPath, title: story.title, description, tags: [...story.tags, '해외', '지식', '신기한영상'], category: WORLD_CATEGORY },
        'world',
      );
      await this.uploads.updateStatus(upload.id, UploadStatus.PUBLISHED, { youtubeId: videoId, youtubeUrl: videoUrl, uploadedAt: new Date() });
      this.logger.log(`=== [world] 완료: ${videoUrl} ===`);
      await this.discord(`🌍 [${CHANNELS.world.name}] 업로드 완료`, `**${story.title}**\n${videoUrl}`, 0x3987e5);
      return { success: true, uploadId: upload.id, url: videoUrl };
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e);
      this.logger.error(`[world] 실패: ${error}`);
      await this.uploads.updateStatus(upload.id, UploadStatus.FAILED, { errorMessage: error });
      const reauth = error.includes('invalid_grant')
        ? `\n\n🔐 토큰 만료 → https://youtube-shorts-jw.fly.dev/youtube/auth 에서 **${CHANNELS.world.name}** 계정으로 재인증 후 \`fly secrets set ${CHANNELS.world.tokenEnv}=값 -a youtube-shorts-jw\``
        : '';
      await this.discord(`⚠️ [${CHANNELS.world.name}] 업로드 실패`, error.slice(0, 1500) + reauth, 0xff4444);
      return { success: false, uploadId: upload.id, error };
    } finally {
      this.running = false;
    }
  }

  private async discord(title: string, description: string, color: number): Promise<void> {
    const webhookUrl = this.config.get<string>('DISCORD_WEBHOOK_URL');
    if (!webhookUrl) return;
    const payload = JSON.stringify({ embeds: [{ title, description, color }] });
    await new Promise<void>((resolve) => {
      const u = new URL(webhookUrl);
      const req = https.request(
        { hostname: u.hostname, path: u.pathname + u.search, method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } },
        (res) => { res.resume(); res.on('end', () => resolve()); },
      );
      req.setTimeout(10000, () => { req.destroy(); resolve(); });
      req.on('error', () => resolve());
      req.end(payload);
    });
  }
}
