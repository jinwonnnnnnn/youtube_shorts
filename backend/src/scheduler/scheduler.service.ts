import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import * as https from 'https';
import * as http from 'http';
import { ContentService, CATEGORIES } from '../content/content.service';
import { TtsService } from '../tts/tts.service';
import { VideoService } from '../video/video.service';
import { YoutubeService } from '../youtube/youtube.service';
import { UploadsService } from '../uploads/uploads.service';
import { UploadStatus } from '@prisma/client';

// ─── 카테고리별 쿠팡 파트너스 링크 ──────────────────────────────────────────
// 실제 링크: https://partners.coupang.com 에서 발급 후 교체
const AFFILIATE_LINKS: Record<string, { label: string; url: string }[]> = {
  'AI & Technology': [
    { label: '📱 고성능 노트북 최저가', url: 'https://link.coupang.com/a/YOUR_AI_LINK_1' },
    { label: '⌨️ 기계식 키보드 추천', url: 'https://link.coupang.com/a/YOUR_AI_LINK_2' },
    { label: '🖥️ 모니터 특가', url: 'https://link.coupang.com/a/YOUR_AI_LINK_3' },
  ],
  'Finance Tips': [
    { label: '📚 재테크 베스트셀러', url: 'https://link.coupang.com/a/YOUR_FIN_LINK_1' },
    { label: '🗒️ 가계부 추천', url: 'https://link.coupang.com/a/YOUR_FIN_LINK_2' },
    { label: '💳 체크카드 혜택 비교', url: 'https://link.coupang.com/a/YOUR_FIN_LINK_3' },
  ],
  'Health & Fitness': [
    { label: '💪 홈트 기구 특가', url: 'https://link.coupang.com/a/YOUR_HLT_LINK_1' },
    { label: '🥗 단백질 보충제 추천', url: 'https://link.coupang.com/a/YOUR_HLT_LINK_2' },
    { label: '🧘 요가매트 베스트', url: 'https://link.coupang.com/a/YOUR_HLT_LINK_3' },
  ],
  'Life Hacks': [
    { label: '🧹 청소 용품 특가', url: 'https://link.coupang.com/a/YOUR_LH_LINK_1' },
    { label: '📦 수납 정리함 추천', url: 'https://link.coupang.com/a/YOUR_LH_LINK_2' },
    { label: '🛒 생활용품 모음전', url: 'https://link.coupang.com/a/YOUR_LH_LINK_3' },
  ],
  'Quick Facts': [
    { label: '📖 지식 교양 베스트셀러', url: 'https://link.coupang.com/a/YOUR_QF_LINK_1' },
    { label: '🎮 두뇌 트레이닝 게임', url: 'https://link.coupang.com/a/YOUR_QF_LINK_2' },
    { label: '🎧 집중력 높이는 이어폰', url: 'https://link.coupang.com/a/YOUR_QF_LINK_3' },
  ],
};

const AFFILIATE_DISCLAIMER =
  '이 영상의 링크는 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.';

function buildAffiliateBlock(category: string): string {
  const links = AFFILIATE_LINKS[category];
  if (!links?.length) return '';
  const lines = links.map((l) => `${l.label} → ${l.url}`).join('\n');
  return `\n\n🛒 이 영상과 관련된 추천 상품\n${lines}\n\n${AFFILIATE_DISCLAIMER}`;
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
  ) {}

  // ─── 카테고리별 최적 업로드 시간 (KST → UTC) — 매일 모든 카테고리 업로드 ───

  @Cron('0 10 * * *', { timeZone: 'UTC' }) // 19:00 KST
  async uploadAiTech() { await this.runPipeline('AI & Technology'); }

  @Cron('0 3 * * *', { timeZone: 'UTC' }) // 12:00 KST
  async uploadFinance() { await this.runPipeline('Finance Tips'); }

  @Cron('0 22 * * *', { timeZone: 'UTC' }) // 07:00 KST (다음날)
  async uploadHealth() { await this.runPipeline('Health & Fitness'); }

  @Cron('0 12 * * *', { timeZone: 'UTC' }) // 21:00 KST
  async uploadLifeHacks() { await this.runPipeline('Life Hacks'); }

  @Cron('0 13 * * *', { timeZone: 'UTC' }) // 22:00 KST
  async uploadQuickFacts() { await this.runPipeline('Quick Facts'); }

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
      // 1단계: Claude API 콘텐츠 생성
      this.logger.log('[1/4] Claude API - 콘텐츠 생성 중...');
      const [recentUploads, trendingTitles] = await Promise.all([
        this.uploads.findAll({ take: 10 }),
        this.youtube.getTrending().catch(() => [] as string[]),
      ]);
      if (trendingTitles.length > 0) {
        this.logger.log(`트렌딩 ${trendingTitles.length}개 참고: ${trendingTitles.slice(0, 3).join(' / ')}`);
      }
      const recentTitles = recentUploads
        .filter((u) => u.status === 'PUBLISHED' && u.title)
        .map((u) => u.title);
      const generated = await this.content.generateContent(categoryOverride, recentTitles, trendingTitles);

      // 카테고리 맞는 쿠팡 어필리에이트 블록 추가
      const affiliateBlock = buildAffiliateBlock(generated.category);
      const fullDescription = generated.description + affiliateBlock;

      upload = await this.uploads.updateStatus(upload.id, UploadStatus.SCRIPT_GENERATED, {
        title: generated.title,
        description: fullDescription,
        script: generated.script,
        tags: generated.tags,
      });

      // 2단계: Google TTS 음성 합성
      this.logger.log('[2/4] Google TTS - 음성 합성 중...');
      const audioPath = await this.tts.synthesize(generated.script, upload.id);
      upload = await this.uploads.updateStatus(upload.id, UploadStatus.AUDIO_GENERATED, { audioPath });

      // 3단계: FFmpeg 영상 조립
      this.logger.log('[3/4] FFmpeg - 영상 조립 중...');
      const videoPath = await this.video.assemble({
        audioPath,
        script: generated.script,
        title: generated.title,
        category: generated.category,
        uploadId: upload.id,
        pexelsQuery: generated.pexelsQuery,
      });
      upload = await this.uploads.updateStatus(upload.id, UploadStatus.VIDEO_ASSEMBLED, { videoPath });

      // 4단계: YouTube 업로드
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

      this.logger.log(`=== 파이프라인 완료! ${videoUrl} ===`);
      await this.notifyDiscord(generated.title, generated.category, videoUrl);
      return { success: true, uploadId: upload.id };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      this.logger.error(`파이프라인 실패: ${error}`);
      await this.uploads.updateStatus(upload.id, UploadStatus.FAILED, { errorMessage: error });
      return { success: false, uploadId: upload.id, error };
    } finally {
      this.running.delete(lockKey);
    }
  }

  private async notifyDiscord(title: string, category: string, videoUrl: string): Promise<void> {
    const webhookUrl = this.config.get<string>('DISCORD_WEBHOOK_URL');
    if (!webhookUrl) return;

    const categoryEmoji: Record<string, string> = {
      'AI & Technology': '🤖',
      'Finance Tips': '💰',
      'Health & Fitness': '💪',
      'Life Hacks': '💡',
      'Quick Facts': '🔥',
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
        (res) => { res.resume(); res.on('end', resolve); },
      );
      req.on('error', (e) => this.logger.warn(`Discord 알림 실패: ${e.message}`));
      req.write(payload);
      req.end();
    });
  }

  getStatus() {
    const todayCategory = this.content.getTodayCategory();
    return {
      isRunning: this.running.size > 0,
      runningCategories: [...this.running],
      todayCategory: todayCategory.name,
      dailyUploads: 5,
      schedule: CATEGORIES.map((c) => ({
        category: c.name,
        targetAge: c.targetAge,
        uploadTime: `${c.uploadHour}:00 KST`,
      })),
    };
  }
}
