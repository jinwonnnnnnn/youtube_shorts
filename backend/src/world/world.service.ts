import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as https from 'https';
import * as fs from 'fs';
import { UploadStatus, type Upload } from '@prisma/client';
import type { Box, WorldStory } from './world-plan';

export type WorldResult = { success: boolean; uploadId?: string; url?: string; error?: string };
import { UploadsService } from '../uploads/uploads.service';
import { YoutubeService } from '../youtube/youtube.service';
import { TtsService } from '../tts/tts.service';
import { MusicService } from '../music/music.service';
import { CHANNELS, WORLD_CATEGORY } from '../channels';
import { WorldContentService } from './world-content.service';
import { WorldVideoService } from './world-video.service';
import { ContentService } from '../content/content.service';
import { VideoService } from '../video/video.service';
import { creditFor } from './commons';

// 2번 채널 "올인포월드" 파이프라인 — 해외 지식 대본 → TTS → 장면별 실사 영상 → 업로드 (channel='world')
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
    private readonly mainContent: ContentService,
    private readonly video: VideoService,
  ) {}

  // 19:00 자동 업로드는 WorldCandidatesService.scheduledUpload (허락받은 후보 우선, 없으면 run())

  // 자동: 커먼즈 실제 영상 선택 → 대본
  async run(): Promise<WorldResult> {
    return this.execute('커먼즈 자동', async (used, mine) => {
      const usedClips = new Set(mine.map((u) => u.sourceUrl).filter((x): x is string => !!x));
      const story = await this.content.generate(used, usedClips);
      // 출처는 표기 의무가 있는 CC BY만 (12/02 사용자 요청: 필요한 것만 표기, 나머지는 아무것도 안 남김)
      const credit = creditFor(story.clip);
      return { story, description: credit ? `${story.description}\n\n${credit}` : story.description, visualStyle: 'commons-clip' };
    });
  }

  // 일러스트 형식 (12/22 테스트): 소재·대본은 커먼즈 선택과 같게, 화면은 남의 실사 영상 대신 AI 일러스트 5컷
  // — 실사+AI내레이션 형식이 새 채널에서도 피드 노출 0 → 땃쥐노땃쥐에서 검증된 일러스트 형식으로 원인 확인
  async runIllustrated(): Promise<WorldResult> {
    return this.execute('일러스트', async (used, mine) => {
      const usedClips = new Set(mine.map((u) => u.sourceUrl).filter((x): x is string => !!x));
      const story = await this.content.generate(used, usedClips);
      // 실사 영상을 가리키는 표현("지금 보시는 이건") 그대로여도 일러스트가 같은 장면을 그려 어색하지 않음
      return { story, description: story.description, visualStyle: 'illustrated', illustrated: true };
    });
  }

  // 수동: 사용자가 원작자 허락을 받고 등록한 영상 URL (유튜브·틱톡·인스타 등) → 장면을 보고 대본
  // preset: 사용자가 확인한 제목·대본 초안 — 있으면 그대로 사용 (없으면 장면을 보고 새로 작성)
  async runFromUrl(input: { url: string; credit: string; note?: string; permission: boolean; preset?: { title: string; script: string; description: string; tags: string[] } }): Promise<WorldResult> {
    if (input.permission !== true) return { success: false, error: '원작자 사용 허락 확인이 필요합니다' };
    if (!/^https?:\/\//.test(input.url ?? '')) return { success: false, error: '영상 URL이 올바르지 않습니다' };
    if (!input.credit?.trim()) return { success: false, error: '원작자(채널명/계정)를 입력해 주세요' };
    return this.execute('허락받은 영상', async (used, _mine, uploadId) => {
      const src = await this.worldVideo.fetchPermitted(input.url, uploadId);
      this.logger.log(`[world] 허락받은 영상: "${src.title}" ${src.duration}s ${src.width}x${src.height}`);
      const frames = await this.worldVideo.frames(src.path, src.duration);
      let s = input.preset;
      if (!s) {
        if (!frames.length) throw new Error('영상 장면 추출 실패');
        s = await this.content.scriptForFrames(frames, { note: input.note, sourceTitle: src.title }, used);
      }
      // 원본에 새겨진 자막 위치 → 합성 때 흐리게 (12/15)
      const blurBoxes = await this.content.findCaptionBoxes(frames);
      if (blurBoxes.length) this.logger.log(`[world] 원본 자막 ${blurBoxes.length}곳 흐림 처리`);
      const story: WorldStory = {
        ...s,
        clip: { title: src.title, pageUrl: input.url, url: input.url, thumbUrl: '', description: input.note ?? '', artist: input.credit.trim(),
          license: '원작자 허락', duration: src.duration, width: src.width, height: src.height },
      };
      // 12/02 사용자 요청: 출처·"허락받았습니다" 문구를 설명란에 남기지 않음
      return { story, description: s.description, localClip: src.path, visualStyle: 'permitted-clip', blurBoxes };
    });
  }

  // 공통: 업로드 행 생성 → 소재·대본 → TTS → 영상 → 2번 채널 업로드 (+Discord)
  private async execute(
    label: string,
    makeStory: (usedTitles: string[], mine: Upload[], uploadId: string) => Promise<{ story: WorldStory; description: string; localClip?: string; visualStyle: string; blurBoxes?: Box[]; illustrated?: boolean }>,
  ): Promise<WorldResult> {
    if (!this.youtube.hasChannel('world')) return { success: false, error: `${CHANNELS.world.tokenEnv} 미설정` };
    if (this.running) return { success: false, error: '이미 실행 중' };
    this.running = true;
    this.logger.log(`=== [world] 올인포월드 파이프라인 시작 (${label}) ===`);
    let upload = await this.uploads.create({ title: '', description: '', script: '', category: WORLD_CATEGORY, tags: [], scheduledAt: new Date(), channel: 'world' });
    let localClip: string | undefined;
    try {
      // 1. 소재·대본 (이 채널에서 이미 다룬 주제 제외 — DB + 채널 실제 영상 제목)
      const [mine, onChannel] = await Promise.all([
        this.uploads.findAll({ take: 200, channel: 'world' }),
        this.youtube.getChannelVideoTitles(50, 'world'),
      ]);
      const used = [...new Set([...mine.filter((u) => u.id !== upload.id).map((u) => u.title).filter(Boolean), ...onChannel])];
      const made = await makeStory(used, mine, upload.id);
      const { story, description } = made;
      localClip = made.localClip;
      this.logger.log(`[world] 대본: "${story.title}" (${story.script.length}자, 영상 "${story.clip.title}")`);
      upload = await this.uploads.updateStatus(upload.id, UploadStatus.SCRIPT_GENERATED, {
        title: story.title, description, script: story.script, tags: story.tags, sourceUrl: story.clip.url,
      });

      // 2. 음성
      const { audioPath, vttPath, voice } = await this.tts.synthesize(story.script, upload.id, WORLD_CATEGORY);
      upload = await this.uploads.updateStatus(upload.id, UploadStatus.AUDIO_GENERATED, { audioPath, voice });

      // 3. 영상
      const musicPath = (await this.music.getMusicPath('유익한영상', 60).catch(() => null)) ?? undefined;
      let videoPath: string;
      let visualStyle = made.visualStyle;
      if (made.illustrated) {
        // 땃쥐노땃쥐와 같은 일러스트 파이프라인 (장면 5컷 → 자막 합성)
        const scenePrompts = await this.mainContent.generateScenePrompts(story.script, WORLD_CATEGORY, 5);
        videoPath = await this.video.assemble({ audioPath, vttPath, title: story.title, category: WORLD_CATEGORY, uploadId: upload.id, script: story.script, musicPath, scenePrompts });
        visualStyle = this.video.lastVisualStyle;
        if (this.video.lastIllustrationError) throw new Error(`일러스트 실패: ${this.video.lastIllustrationError}`);
      } else {
        // 재가공 정보: 위치 배지 + 팩트 카드 2장 (12/22)
        const { place, facts } = await this.content.enrich(story.title, story.script);
        this.logger.log(`[world] 재가공: 위치 "${place}" · 팩트 ${facts.length}개`);
        videoPath = await this.worldVideo.assemble({ story, audioPath, vttPath, uploadId: upload.id, musicPath, localClip, blurBoxes: made.blurBoxes, place, facts });
      }
      upload = await this.uploads.updateStatus(upload.id, UploadStatus.VIDEO_ASSEMBLED, { videoPath, visualStyle });

      // 4. 업로드 (2번 채널 토큰)
      await this.uploads.updateStatus(upload.id, UploadStatus.UPLOADING);
      const { videoId, videoUrl } = await this.youtube.upload(
        { videoPath, title: story.title, description, tags: [...story.tags, '해외', '지식', '신기한영상'], category: WORLD_CATEGORY },
        'world',
      );
      await this.uploads.updateStatus(upload.id, UploadStatus.PUBLISHED, { youtubeId: videoId, youtubeUrl: videoUrl, uploadedAt: new Date() });
      await this.youtube.postComment(videoId, await this.content.engagementComment(story.title, story.script), 'world');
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
      const credit = /credit balance is too low/i.test(error) ? '💳 **Anthropic API 크레딧 부족** — console.anthropic.com → Plans & Billing에서 충전해 주세요' : '';
      await this.discord(`⚠️ [${CHANNELS.world.name}] 업로드 실패 (${label})`, credit || error.slice(0, 1500) + reauth, 0xff4444);
      return { success: false, uploadId: upload.id, error };
    } finally {
      this.running = false;
      if (localClip) try { fs.unlinkSync(localClip); } catch { /* 이미 정리됨 */ }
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
