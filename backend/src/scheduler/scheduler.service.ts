import { planCleanup } from './cleanup-plan';
import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import * as https from 'https';
import * as http from 'http';
import { ContentService } from '../content/content.service';
import { TtsService } from '../tts/tts.service';
import { VideoService } from '../video/video.service';
import { YoutubeService } from '../youtube/youtube.service';
import { UploadsService } from '../uploads/uploads.service';
import { AgentEventsGateway } from '../agent-events/agent-events.gateway';
import { TrendsService } from '../trends/trends.service';
import { ThumbnailService } from '../thumbnail/thumbnail.service';
import { AnalyticsService } from '../analytics/analytics.service';
import { CommunityService } from '../community/community.service';
import { MusicService } from '../music/music.service';
import { CandidatesService } from '../candidates/candidates.service';
import { WorldService } from '../world/world.service';
import { UploadStatus } from '@prisma/client';
import { CHANNELS, CHANNEL_IDS, type ChannelId } from '../channels';

// ─── 카테고리별 쿠팡 파트너스 링크 ──────────────────────────────────────────
// 실제 링크: https://partners.coupang.com 에서 발급 후 교체
const AFFILIATE_LINKS: Record<string, { label: string; url: string }[]> = {
  '유익한영상': [
    { label: '📗 부의 추월차선', url: 'https://link.coupang.com/a/fx3lDBFEnk' },
    { label: '📙 돈의 심리학', url: 'https://link.coupang.com/a/fx3mHQ5Kns' },
    { label: '📘 사피엔스', url: 'https://link.coupang.com/a/fx3yGjZCHA' },
  ],
  '이거누구잘못임?': [
    { label: '📗 연애의 온도', url: 'https://link.coupang.com/a/fx3xHcluWO' },
    { label: '📙 관계의 법칙', url: 'https://link.coupang.com/a/fx3zOtfXwG' },
    { label: '💌 커플 다이어리', url: 'https://link.coupang.com/a/fx3nMfkjS0' },
  ],
  'Funny Stories': [
    { label: '📗 웃긴 에세이 모음', url: 'https://link.coupang.com/a/fx3yGjZCHA' },
    { label: '🎮 스트레스 해소 장난감', url: 'https://link.coupang.com/a/fx3tuj2an6' },
    { label: '☕ 텀블러', url: 'https://link.coupang.com/a/fx3qy6FBIW' },
  ],
};

const AFFILIATE_DISCLAIMER =
  '이 영상의 링크는 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.';

function buildAffiliateBlock(category: string): string {
  const links = AFFILIATE_LINKS[category];
  if (!links?.length) return '';
  const lines = links.map((l) => `${l.label}\n${l.url}`).join('\n\n');
  return `\n\n━━━━━━━━━━━━━━━━━━━━\n🛒 이 영상 관련 추천 상품\n━━━━━━━━━━━━━━━━━━━━\n${lines}\n\n${AFFILIATE_DISCLAIMER}`;
}

@Injectable()
export class SchedulerService {
  private readonly logger = new Logger(SchedulerService.name);
  // 카테고리별 실행 잠금 (동시 실행 방지)
  private readonly running = new Set<string>();

  constructor(
    private readonly content: ContentService,
    private readonly tts: TtsService,
    private readonly video: VideoService,
    private readonly youtube: YoutubeService,
    private readonly uploads: UploadsService,
    private readonly config: ConfigService,
    private readonly agentEvents: AgentEventsGateway,
    private readonly trends: TrendsService,
    private readonly thumbnail: ThumbnailService,
    private readonly analytics: AnalyticsService,
    private readonly community: CommunityService,
    private readonly music: MusicService,
    private readonly candidates: CandidatesService,
    private readonly world: WorldService,
  ) {}

  // ─── 하루 1개 고품질 업로드 — 매일 17:00 KST (= 08:00 UTC) ───
  // 데이터 분석 결과: 17시가 평균 조회수 최고 시간대 + Funny Stories가 유일한 성과 카테고리
  // → 매일 Funny Stories 1개로 집중 (이거누구잘못임?·유익한영상은 성과 0 → 자동 스케줄 제외, 수동 트리거는 가능)

  @Cron('0 8 * * *', { timeZone: 'UTC' })  // 매일 17:00 KST — Funny Stories
  async uploadFunnyStories() { await this.runPipeline('Funny Stories'); }

  // ─── 저조 영상 자동 정리 — 매일 06:00 KST (= 21:00 UTC) ───
  // 업로드 후 N일 지났는데 조회수 300 미만이면 삭제. 12/01 사용자 요청: 땃쥐노땃쥐는 7일 (이전 14일·주 1회)
  // 영상은 보통 첫 1~3일에 터지거나 말거나 → 7일이면 판단 충분. 2번 채널은 초기라 14일 유지
  @Cron('0 21 * * *', { timeZone: 'UTC' })
  async weeklyCleanup() {
    const MIN_AGE: Record<ChannelId, number> = { main: 7, world: 14 };
    // 채널별로 정리 (2번 채널은 토큰이 있을 때만)
    for (const ch of CHANNEL_IDS.filter((c) => this.youtube.hasChannel(c))) {
      this.logger.log(`=== 저조 영상 자동 정리 [${ch}] (${MIN_AGE[ch]}일+ & 300뷰 미만) ===`);
      let r: Awaited<ReturnType<typeof this.cleanupLowPerformingVideos>> | null = null;
      let err = '';
      try {
        r = await this.cleanupLowPerformingVideos(300, 0, MIN_AGE[ch], false, ch);
      } catch (e) {
        err = e instanceof Error ? e.message : String(e);
        this.logger.warn(`주간 정리 실패 [${ch}]: ${err}`);
      }
      if (r) this.logger.log(`주간 정리 완료 [${ch}]: 삭제 ${r.deleted} / 보존 ${r.kept} / 스킵 ${r.skipped}`);
      if (!err && r?.log[0] === '게시된 영상 없음') continue;
      // 매일 돌기 때문에 지운 것도 실패도 없으면 Discord 생략 (알림 피로 방지)
      if (!err && r && r.deleted === 0 && !r.log.some((l) => l.startsWith('[삭제실패]'))) continue;
      // 결과를 Discord로 보고 — 정리가 조용히 실패해도 알 수 있게 (2026-11: 52개 미삭제를 뒤늦게 발견)
      const failures = r?.log.filter((l) => l.startsWith('[삭제실패]')) ?? [];
      await this.sendDiscordEmbed({
        title: `${r && failures.length === 0 ? '🧹 저조 영상 정리 완료' : '⚠️ 저조 영상 정리 문제'} — ${CHANNELS[ch].name}`,
        description: r
          ? `삭제 **${r.deleted}** / 보존 ${r.kept} / 스킵 ${r.skipped}` +
            (failures.length ? `\n\n삭제 실패 ${failures.length}건:\n${failures.slice(0, 5).join('\n').slice(0, 1500)}` : '')
          : `정리 중단: ${err.slice(0, 1500)}`,
        color: r && failures.length === 0 ? 0x44bb66 : 0xff4444,
      });
    }
  }

  private async sendDiscordEmbed(embed: { title: string; description: string; color: number }): Promise<void> {
    const webhookUrl = this.config.get<string>('DISCORD_WEBHOOK_URL');
    if (!webhookUrl) return;
    const payload = JSON.stringify({ embeds: [embed] });
    await new Promise<void>((resolve) => {
      const parsed = new URL(webhookUrl);
      const req = require('https').request(
        { hostname: parsed.hostname, path: parsed.pathname + parsed.search, method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } },
        (res: any) => { res.resume(); res.on('end', resolve); },
      );
      req.setTimeout(10000, () => { req.destroy(); resolve(); });
      req.on('error', () => resolve());
      req.write(payload);
      req.end();
    });
  }

  // ─── 파이프라인 실행 ──────────────────────────────────────────────────

  async runPipeline(
    categoryOverride?: string,
  ): Promise<{ success: boolean; uploadId?: string; error?: string }> {
    const lockKey = categoryOverride ?? '__manual__';

    if (this.running.has(lockKey)) {
      return { success: false, error: `이미 실행 중: ${lockKey}` };
    }

    this.running.add(lockKey);
    this.logger.log(`=== YouTube Shorts 파이프라인 시작 [${lockKey}] ===`);

    let upload = await this.uploads.create({
      title: '',
      description: '',
      script: '',
      category: '',
      tags: [],
      scheduledAt: new Date(),
    });

    try {
      // ── 컨텐츠발굴자 에이전트 ──
      this.agentEvents.emit('content', 'working', 'Google 트렌딩 분석 중...', { category: lockKey });
      this.logger.log('[1/4] 트렌딩 분석 + Claude 콘텐츠 생성 중...');
      const [recentUploads, googleTrends, channelTitles] = await Promise.all([
        this.uploads.findAll({ take: 20, channel: 'main' }),
        this.trends.getKoreanTrending(),
        this.youtube.getChannelVideoTitles(50),
      ]);
      if (googleTrends.length > 0) {
        this.agentEvents.emit('content', 'working', `Google Trends ${googleTrends.length}개 발견! 주제 선정 중...`, { category: lockKey });
      }
      const dbTitles = recentUploads
        .filter((u) => (u.status === 'PUBLISHED' || u.status === 'DELETED') && u.title)
        .map((u) => u.title);
      const recentTitles = [...new Set([...channelTitles, ...dbTitles])];
      if (channelTitles.length > 0) {
        this.logger.log(`채널 기존 영상 ${channelTitles.length}개 제목 로드 → 중복 방지`)
      }
      this.agentEvents.emit('content', 'working', 'Claude가 트렌딩 분석 후 콘텐츠 생성 중...', { category: lockKey });
      const insight = this.analytics.getInsight();
      const analyticsHints = insight?.promptHints ?? '';
      const communitySeeds = await this.community.getSeeds();
      // 유튜브 경쟁사 바이럴 쇼츠 제목도 소재로 투입 (검증된 인기 소재)
      const viralTitles = (insight?.topCompetitors ?? [])
        .filter((c) => c.category === '웃긴썰')
        .map((c) => c.title)
        .slice(0, 4);
      if (viralTitles.length > 0) {
        communitySeeds.funny = [...viralTitles, ...communitySeeds.funny];
        this.logger.log(`유튜브 바이럴 소재 ${viralTitles.length}개 추가 투입`);
      }
      const isFunny = !categoryOverride || categoryOverride === 'Funny Stories';

      // 0순위: 사용자가 승인한 후보가 있으면 그걸로 제작 (승인 큐)
      let generated;
      // 모음 모드(COMPILATION_MODE=on): 승인 후보 N개(COMPILATION_SIZE, 기본 3)를 묶어 1영상
      const compSize = Math.max(2, parseInt(process.env.COMPILATION_SIZE || '3', 10));
      const compOn = isFunny && /^(1|true|on)$/i.test(process.env.COMPILATION_MODE || '');
      const batch = compOn ? await this.candidates.takeNextApprovedBatch(compSize).catch(() => []) : [];
      if (batch.length >= 2) {
        this.logger.log(`모음 모드: 승인 후보 ${batch.length}개 묶음 → 1영상`);
        this.agentEvents.emit('content', 'working', `모음 영상 제작 (썰 ${batch.length}개)`, { category: lockKey });
        generated = await this.content.generateCompilationStory(
          batch.map((b) => ({ text: b.storyText, sourceUrl: b.sourceUrl ?? undefined })),
          recentTitles,
          analyticsHints,
        );
      } else if (batch.length === 1) {
        const b = batch[0];
        this.logger.log(`모음 모드지만 후보 1개 → 단건 제작: "${b.title}"`);
        generated = await this.content.generateFromApprovedStory(b.storyText, b.sourceUrl ?? '', recentTitles, analyticsHints);
      } else {
        const approved = isFunny ? await this.candidates.takeNextApproved().catch(() => null) : null;
        if (approved) {
          this.logger.log(`승인된 후보 사용: "${approved.title}" (출처: ${approved.sourceUrl ?? '-'})`);
          this.agentEvents.emit('content', 'working', `승인된 콘텐츠 제작: "${approved.title}"`, { category: lockKey });
          generated = await this.content.generateFromApprovedStory(approved.storyText, approved.sourceUrl ?? '', recentTitles, analyticsHints);
        } else {
          // 하이브리드: 실제 커뮤니티 썰(텍스트 사이트 + 짤 비전)을 1순위 소재로 (웃긴썰만)
          const [zzalImages, textStories] = isFunny
            ? await Promise.all([
                this.community.getZzalImages().catch(() => []),
                this.community.getTextStories().then((t) => this.candidates.filterUnusedTexts(t)).catch(() => []),
              ])
            : [[], []];
          const realTexts = textStories.map((s) => ({ text: `${s.title}. ${s.body}`, sourceUrl: s.url }));
          generated = await this.content.generateContent(categoryOverride, recentTitles, googleTrends, analyticsHints, communitySeeds, zzalImages, realTexts);
        }
      }
      this.agentEvents.emit('content', 'done', `완료! "${generated.title}"`, { category: generated.category, result: generated.title });

      // 카테고리 맞는 쿠팡 어필리에이트 블록 추가 + 짤 원글 출처(있으면)
      const affiliateBlock = buildAffiliateBlock(generated.category);
      const sourceBlock = generated.sourceUrl ? `\n\n📌 원글 출처: ${generated.sourceUrl}` : '';
      const fullDescription = generated.description + sourceBlock + affiliateBlock;
      if (generated.sourceUrl) this.logger.log(`원글 출처: ${generated.sourceUrl}`);

      upload = await this.uploads.updateStatus(upload.id, UploadStatus.SCRIPT_GENERATED, {
        title: generated.title,
        description: fullDescription,
        script: generated.script,
        category: generated.category,
        tags: generated.tags,
        sourceUrl: generated.sourceUrl,
      });

      // ── 영상제작자 에이전트 ──
      this.agentEvents.emit('production', 'working', '음성 합성 시작...', { category: generated.category });
      const ttsLabel = 'OpenAI TTS';
      this.logger.log(`[2/4] ${ttsLabel} - 음성 합성 중...`);
      const { audioPath, vttPath, voice } = await this.tts.synthesize(generated.script, upload.id, generated.category);
      upload = await this.uploads.updateStatus(upload.id, UploadStatus.AUDIO_GENERATED, { audioPath, voice });
      this.agentEvents.emit('production', 'working', 'Pexels 영상 소재 검색 중...', { category: generated.category });

      this.logger.log('[3/4] FFmpeg - 영상 조립 중...');
      let musicPath: string | undefined;
      try {
        const mp = await this.music.getMusicPath(generated.category, 60);
        if (mp) musicPath = mp;
      } catch { /* 배경음악 실패해도 영상 진행 */ }

      // AI 웹툰 일러스트용 장면 프롬프트 (스토리 카테고리만)
      let scenePrompts: string[] | undefined;
      if (generated.category === 'Funny Stories' || generated.category === '이거누구잘못임?') {
        this.agentEvents.emit('production', 'working', 'AI 웹툰 일러스트 생성 중...', { category: generated.category });
        // 모음 영상은 썰 수에 비례해 장면 수 증가 (최대 8)
        const sceneCount = batch.length >= 2 ? Math.min(8, batch.length * 2) : 5;
        scenePrompts = await this.content.generateScenePrompts(generated.script, generated.category, sceneCount);
      }

      const videoPath = await this.video.assemble({
        audioPath,
        vttPath,
        title: generated.title,
        category: generated.category,
        uploadId: upload.id,
        pexelsQuery: generated.pexelsQuery,
        script: generated.script,
        musicPath,
        scenePrompts,
      });
      upload = await this.uploads.updateStatus(upload.id, UploadStatus.VIDEO_ASSEMBLED, { videoPath, visualStyle: this.video.lastVisualStyle });
      this.agentEvents.emit('production', 'done', '영상 조립 완료! YouTube 업로드 중...', { category: generated.category });
      // 일러스트 실패로 다크 테마 폴백되면 알림 (업로드는 계속) — 12/03 이미지 모델 퇴역을 아무도 몰랐음
      if (this.video.lastIllustrationError) {
        const e = this.video.lastIllustrationError;
        const hint = /does not exist|model/i.test(e) ? '\n\n→ OpenAI 이미지 모델 변경 필요 (`OPENAI_IMAGE_MODEL`)'
          : /billing|quota|insufficient|credit/i.test(e) ? '\n\n💳 OpenAI 크레딧 확인 필요' : '';
        await this.sendDiscordEmbed({ title: `⚠️ ${CHANNELS.main.name} 일러스트 실패 — 다크 테마로 업로드됨`, description: e.slice(0, 1200) + hint, color: 0xffaa33 });
      }

      // ── 수익화연구자 에이전트 ──
      this.agentEvents.emit('monetization', 'working', `쿠팡 링크 삽입 중 [${generated.category}]...`, { category: generated.category });
      this.logger.log('[4/4] YouTube - 업로드 중...');
      await this.uploads.updateStatus(upload.id, UploadStatus.UPLOADING);

      const { videoId, videoUrl } = await this.youtube.upload({
        videoPath,
        title: generated.title,
        description: fullDescription,
        tags: generated.tags,
        category: generated.category,
      });

      await this.uploads.updateStatus(upload.id, UploadStatus.PUBLISHED, {
        youtubeId: videoId,
        youtubeUrl: videoUrl,
        uploadedAt: new Date(),
      });

      // 썸네일 생성 + 업로드 (실패해도 파이프라인 중단 안 함)
      this.agentEvents.emit('monetization', 'working', '썸네일 생성 중...', { category: generated.category });
      try {
        const thumbPath = await this.thumbnail.generate(generated.title, generated.category, upload.id);
        await this.youtube.setThumbnail(videoId, thumbPath);
        // 참여 유도 댓글 (고정은 Studio에서 수동 — API 미지원)
        await this.youtube.postComment(videoId, await this.content.engagementComment(generated.title, generated.script));
        this.agentEvents.emit('monetization', 'done', `완료! 썸네일 + 수익화 링크 활성화`, { category: generated.category, result: videoUrl });
      } catch (thumbErr) {
        this.logger.warn(`썸네일 처리 실패 (무시): ${thumbErr instanceof Error ? thumbErr.message : String(thumbErr)}`);
        this.agentEvents.emit('monetization', 'done', `업로드 완료! (썸네일 설정 실패)`, { category: generated.category, result: videoUrl });
      }
      this.agentEvents.idle('content');
      this.agentEvents.idle('production');

      this.logger.log(`=== 파이프라인 완료! ${videoUrl} ===`);
      await this.notifyDiscord(generated.title, generated.category, videoUrl);
      return { success: true, uploadId: upload.id };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      this.logger.error(`파이프라인 실패: ${error}`);
      await this.uploads.updateStatus(upload.id, UploadStatus.FAILED, { errorMessage: error });
      if (error.includes('invalid_grant')) {
        await this.notifyDiscordReauth();
      } else {
        // 12/02 크레딧 소진으로 업로드가 조용히 실패 → 실패는 항상 Discord로
        const credit = /credit balance is too low/i.test(error);
        await this.sendDiscordEmbed({
          title: `⚠️ ${CHANNELS.main.name} 업로드 실패`,
          description: credit ? '💳 **Anthropic API 크레딧 부족** — console.anthropic.com → Plans & Billing에서 충전해 주세요. 충전 후 대시보드에서 재시도하면 돼요.' : error.slice(0, 1500),
          color: 0xff4444,
        });
      }
      return { success: false, uploadId: upload.id, error };
    } finally {
      this.running.delete(lockKey);
    }
  }

  private async notifyDiscord(title: string, category: string, videoUrl: string): Promise<void> {
    const webhookUrl = this.config.get<string>('DISCORD_WEBHOOK_URL');
    this.logger.log(`Discord 알림 시도 (URL 존재: ${!!webhookUrl})`);
    if (!webhookUrl) return;

    const categoryEmoji: Record<string, string> = {
      '유익한영상': '💡',
      '이거누구잘못임?': '⚖️',
      'Funny Stories': '😂',
    };

    const payload = JSON.stringify({
      embeds: [{
        title: `${categoryEmoji[category] ?? '📹'} 새 쇼츠 업로드 완료!`,
        description: `**${title}**\n\n[▶️ YouTube에서 보기](${videoUrl})`,
        color: 0x7c6fff,
        fields: [
          { name: '카테고리', value: category, inline: true },
          { name: '업로드 시각', value: new Date().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }), inline: true },
        ],
        footer: { text: 'YouTube Shorts 자동화 봇' },
      }],
    });

    await new Promise<void>((resolve) => {
      const parsed = new URL(webhookUrl);
      const protocol = parsed.protocol === 'https:' ? https : http;
      const req = protocol.request(
        { hostname: parsed.hostname, path: parsed.pathname + parsed.search, method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (d: Buffer) => chunks.push(d));
          res.on('end', () => {
            if (res.statusCode === 204) {
              this.logger.log(`Discord 알림 전송 완료 (${res.statusCode})`);
            } else {
              this.logger.warn(`Discord 알림 응답 이상: ${res.statusCode} — ${Buffer.concat(chunks).toString().slice(0, 200)}`);
            }
            resolve();
          });
        },
      );
      req.setTimeout(10000, () => {
        this.logger.warn('Discord 알림 타임아웃 (10s)');
        req.destroy();
        resolve();
      });
      req.on('error', (e) => {
        this.logger.warn(`Discord 알림 실패: ${e.message}`);
        resolve();
      });
      req.write(payload);
      req.end();
    });
  }

  private async notifyDiscordReauth(): Promise<void> {
    const webhookUrl = this.config.get<string>('DISCORD_WEBHOOK_URL');
    if (!webhookUrl) return;

    const authUrl = 'https://youtube-shorts-jw.fly.dev/youtube/auth';
    const payload = JSON.stringify({
      embeds: [{
        title: '🔐 YouTube 재인증 필요',
        description: `refresh_token이 만료됐습니다.\n\n**[👉 여기서 재인증하기](${authUrl})**\n\n인증 후 표시되는 \`refreshToken\` 값을:\n\`\`\`\nfly secrets set YOUTUBE_REFRESH_TOKEN="토큰값" --app youtube-shorts-jw\n\`\`\``,
        color: 0xff4444,
        footer: { text: '재인증 전까지 업로드가 중단됩니다' },
      }],
    });

    await new Promise<void>((resolve) => {
      const parsed = new URL(webhookUrl);
      const req = require('https').request(
        { hostname: parsed.hostname, path: parsed.pathname + parsed.search, method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } },
        (res: any) => { res.resume(); res.on('end', resolve); },
      );
      req.setTimeout(10000, () => { req.destroy(); resolve(); });
      req.on('error', () => resolve());
      req.write(payload);
      req.end();
    });
    this.logger.warn('Discord 재인증 알림 전송 완료');
  }

  async retryPipeline(uploadId: string): Promise<{ success: boolean; uploadId?: string; error?: string }> {
    const upload = await this.uploads.findOne(uploadId);
    if (!upload) return { success: false, error: '업로드를 찾을 수 없습니다' };
    if (!['FAILED', 'AUDIO_GENERATED'].includes(upload.status)) {
      return { success: false, error: '재시도 불가 상태입니다 (FAILED 또는 AUDIO_GENERATED만 가능)' };
    }
    // 2번 채널 행은 썰 파이프라인으로 재시도하면 1번 채널에 잘못 올라감 (12/01 실제 사고: "바닷물이 분홍색인 호수의 비밀"이 땃쥐노땃쥐에 업로드)
    // → 2번 채널 파이프라인으로 새로 제작 (장면 검색어는 저장 안 하므로 새 주제)
    if ((upload.channel ?? 'main') !== 'main') {
      this.logger.log(`재시도 [${upload.channel}] → 2번 채널 파이프라인으로 새로 제작: ${uploadId}`);
      return this.world.run();
    }

    // 콘텐츠 생성 전에 실패했으면 처음부터 새로 실행
    if (!upload.title || !upload.script) {
      this.logger.log(`재시도(새 콘텐츠): ${uploadId}`);
      return this.runPipeline(upload.category || undefined);
    }

    const lockKey = upload.category || `retry_${uploadId}`;
    if (this.running.has(lockKey)) return { success: false, error: `이미 실행 중: ${lockKey}` };
    this.running.add(lockKey);
    this.logger.log(`재시도(동일 콘텐츠): ${uploadId} — "${upload.title}"`);

    try {
      await this.uploads.updateStatus(uploadId, UploadStatus.PENDING, { errorMessage: undefined } as never);

      // ── TTS 재합성 ──
      this.agentEvents.emit('production', 'working', `재시도: 음성 합성 중...`, { category: upload.category });
      const { audioPath, vttPath, voice } = await this.tts.synthesize(upload.script, uploadId);
      await this.uploads.updateStatus(uploadId, UploadStatus.AUDIO_GENERATED, { audioPath, voice });

      // ── 영상 재조립 ──
      this.agentEvents.emit('production', 'working', `재시도: 영상 조립 중...`, { category: upload.category });
      const pexelsQuery = upload.category?.toLowerCase() ?? 'lifestyle';
      const videoPath = await this.video.assemble({
        audioPath, vttPath,
        title: upload.title,
        category: upload.category,
        uploadId,
        pexelsQuery,
      });
      await this.uploads.updateStatus(uploadId, UploadStatus.VIDEO_ASSEMBLED, { videoPath, visualStyle: this.video.lastVisualStyle });

      // ── YouTube 재업로드 ──
      this.agentEvents.emit('monetization', 'working', `재시도: YouTube 업로드 중...`, { category: upload.category });
      await this.uploads.updateStatus(uploadId, UploadStatus.UPLOADING);
      const { videoId, videoUrl } = await this.youtube.upload({
        videoPath,
        title: upload.title,
        description: upload.description,
        tags: (upload.tags as string[]) ?? [],
        category: upload.category,
      });
      await this.uploads.updateStatus(uploadId, UploadStatus.PUBLISHED, {
        youtubeId: videoId, youtubeUrl: videoUrl, uploadedAt: new Date(),
      });

      // ── 썸네일 ──
      try {
        const thumbPath = await this.thumbnail.generate(upload.title, upload.category, uploadId);
        await this.youtube.setThumbnail(videoId, thumbPath);
        await this.youtube.postComment(videoId, await this.content.engagementComment(upload.title, upload.script));
      } catch { /* 썸네일 실패 무시 */ }

      this.agentEvents.emit('monetization', 'done', `재시도 완료!`, { category: upload.category, result: videoUrl });
      await this.notifyDiscord(upload.title, upload.category, videoUrl);
      return { success: true, uploadId };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      this.logger.error(`재시도 실패: ${error}`);
      await this.uploads.updateStatus(uploadId, UploadStatus.FAILED, { errorMessage: error });
      return { success: false, uploadId, error };
    } finally {
      this.running.delete(lockKey);
    }
  }

  getStatus() {
    return {
      isRunning: this.running.size > 0,
      runningCategories: [...this.running],
      dailyUploads: 1,
      schedule: [
        { category: 'Funny Stories', uploadTime: '17:00 KST', cron: '0 8 * * * (UTC)' },
      ],
      note: '매일 17시 Funny Stories 1개 (이거누구잘못임?·유익한영상은 수동 트리거만)',
    };
  }

  // ─── 저조 영상 정리 ───────────────────────────────────────────────────────
  // 100뷰 미만 + 14일 이상 경과 + 카테고리별 최소 3개 보존 후 삭제
  async cleanupLowPerformingVideos(
    minViews = 100,
    keepPerCategory = 3,
    minAgeDays = 14,
    dryRun = false,
    channel: ChannelId = 'main',
  ): Promise<{ deleted: number; kept: number; skipped: number; log: string[] }> {
    this.logger.log(`=== 저조 영상 정리 시작 [${channel}]${dryRun ? ' [DRY-RUN: 삭제 안 함]' : ''} (기준: ${minViews}뷰, 보존 ${keepPerCategory}개/카테고리, 최소 ${minAgeDays}일) ===`);

    const log: string[] = [];
    let deleted = 0, kept = 0, skipped = 0;

    // 1. 게시된 영상 전체 로드
    const all = await this.uploads.findAll({ take: 200, channel });
    const published = all.filter((u) => u.status === 'PUBLISHED' && u.youtubeId);

    if (published.length === 0) {
      return { deleted, kept, skipped, log: ['게시된 영상 없음'] };
    }

    // 2. YouTube 통계 수집 (배치 50개)
    // ⚠️ 통계 조회 실패를 {}로 삼키면 전 영상이 0뷰로 보여 전부 삭제됨 → 실패 시 예외로 정리 전체 중단
    const statsMap: Record<string, { views: number }> = {};
    for (let i = 0; i < published.length; i += 50) {
      const batch = published.slice(i, i + 50).map((u) => u.youtubeId!);
      Object.assign(statsMap, await this.youtube.getVideoStats(batch));
    }

    // 3. 판단 (순수 함수 — cleanup-plan.spec.ts에서 테스트). 통계 0건이면 여기서 예외
    const plan = planCleanup(
      published.map((u) => ({ id: u.id, youtubeId: u.youtubeId!, title: u.title, category: u.category, uploadedAt: u.uploadedAt ?? u.createdAt })),
      statsMap,
      { minViews, keepPerCategory, minAgeDays },
    );

    // 4. 실행
    for (const { video: u, action, views, ageDays } of plan) {
      const cat = u.category || '__unknown__';
      const t = u.title?.slice(0, 30);
      if (action === 'keep-top') { log.push(`[보존-상위] [${cat}] "${t}" ${views}뷰`); kept++; continue; }
      if (action === 'keep-performing') { log.push(`[보존-성과] [${cat}] "${t}" ${views}뷰 ✓`); kept++; continue; }
      if (action === 'skip-new') { log.push(`[스킵-신규] [${cat}] "${t}" ${ageDays}일 (아직 ${minAgeDays}일 미만)`); skipped++; continue; }
      if (action === 'skip-no-stats') { log.push(`[스킵-통계없음] [${cat}] "${t}" (YouTube에서 조회 안 됨)`); skipped++; continue; }
      if (dryRun) { log.push(`[삭제예정] [${cat}] "${t}" ${views}뷰 (${ageDays}일 경과)`); deleted++; continue; }
      try {
        await this.youtube.deleteVideo(u.youtubeId, channel);
        // DB 행은 지우지 않고 DELETED로 표시 — 중복 소재 방지가 "이미 쓴 썰"을 기억하도록 (11/17 호떡 썰 재등장 사고)
        await this.uploads.updateStatus(u.id, 'DELETED');
        log.push(`[삭제] [${cat}] "${t}" ${views}뷰 (${ageDays}일 경과)`);
        deleted++;
      } catch (e) {
        log.push(`[삭제실패] "${t}" — ${(e as Error).message}`);
        skipped++;
      }
    }

    this.logger.log(`정리 완료: 삭제 ${deleted}개, 보존 ${kept}개, 스킵 ${skipped}개`);
    return { deleted, kept, skipped, log };
  }
}
