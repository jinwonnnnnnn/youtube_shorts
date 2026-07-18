import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ContentService, CATEGORIES } from '../content/content.service';
import { TtsService } from '../tts/tts.service';
import { VideoService } from '../video/video.service';
import { YoutubeService } from '../youtube/youtube.service';
import { UploadsService } from '../uploads/uploads.service';
import { UploadStatus } from '@prisma/client';

@Injectable()
export class SchedulerService {
  private readonly logger = new Logger(SchedulerService.name);
  private isRunning = false;

  constructor(
    private readonly content: ContentService,
    private readonly tts: TtsService,
    private readonly video: VideoService,
    private readonly youtube: YoutubeService,
    private readonly uploads: UploadsService,
  ) {}

  // ─── 카테고리별 최적 업로드 시간 (KST → UTC 변환) ───────────────────

  // AI & Technology: 퇴근 후 19:00 KST = 10:00 UTC
  @Cron('0 10 * * *', { timeZone: 'UTC' })
  async uploadAiTech() {
    await this.runIfTodaysCategory('AI & Technology');
  }

  // Finance Tips: 점심 12:00 KST = 03:00 UTC
  @Cron('0 3 * * *', { timeZone: 'UTC' })
  async uploadFinance() {
    await this.runIfTodaysCategory('Finance Tips');
  }

  // Health & Fitness: 아침 07:00 KST = 22:00 UTC (전날)
  @Cron('0 22 * * *', { timeZone: 'UTC' })
  async uploadHealth() {
    await this.runIfTodaysCategory('Health & Fitness');
  }

  // Life Hacks: 저녁 21:00 KST = 12:00 UTC
  @Cron('0 12 * * *', { timeZone: 'UTC' })
  async uploadLifeHacks() {
    await this.runIfTodaysCategory('Life Hacks');
  }

  // Quick Facts: 늦은 밤 22:00 KST = 13:00 UTC
  @Cron('0 13 * * *', { timeZone: 'UTC' })
  async uploadQuickFacts() {
    await this.runIfTodaysCategory('Quick Facts');
  }

  // ─── 오늘 카테고리인지 확인 후 실행 ─────────────────────────────────

  private async runIfTodaysCategory(categoryName: string): Promise<void> {
    const todayCategory = this.content.getTodayCategory();
    if (todayCategory.name !== categoryName) return;

    this.logger.log(`[스케줄] ${categoryName} 업로드 시간 도달 (타겟: ${todayCategory.targetAge})`);
    await this.runPipeline(categoryName);
  }

  // ─── 파이프라인 실행 ──────────────────────────────────────────────────

  async runPipeline(
    categoryOverride?: string,
  ): Promise<{ success: boolean; uploadId?: string; error?: string }> {
    if (this.isRunning) {
      return { success: false, error: '파이프라인이 이미 실행 중입니다.' };
    }

    this.isRunning = true;
    this.logger.log('=== YouTube Shorts 파이프라인 시작 ===');

    let upload = await this.uploads.create({
      title: '',
      description: '',
      script: '',
      category: '',
      tags: [],
      scheduledAt: new Date(),
    });

    try {
      // 1단계: Claude API 콘텐츠 생성 (최근 제목 중복 방지 + 트렌딩 참고)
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

      upload = await this.uploads.updateStatus(upload.id, UploadStatus.SCRIPT_GENERATED, {
        title: generated.title,
        description: generated.description,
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
        description: generated.description,
        tags: generated.tags,
        category: generated.category,
      });

      await this.uploads.updateStatus(upload.id, UploadStatus.PUBLISHED, {
        youtubeId: videoId,
        youtubeUrl: videoUrl,
        uploadedAt: new Date(),
      });

      this.logger.log(`=== 파이프라인 완료! ${videoUrl} ===`);
      return { success: true, uploadId: upload.id };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      this.logger.error(`파이프라인 실패: ${error}`);
      await this.uploads.updateStatus(upload.id, UploadStatus.FAILED, { errorMessage: error });
      return { success: false, uploadId: upload.id, error };
    } finally {
      this.isRunning = false;
    }
  }

  getStatus() {
    const todayCategory = this.content.getTodayCategory();
    return {
      isRunning: this.isRunning,
      todayCategory: todayCategory.name,
      targetAge: todayCategory.targetAge,
      uploadHour: `${todayCategory.uploadHour}:00 KST`,
      schedule: CATEGORIES.map((c) => ({
        category: c.name,
        targetAge: c.targetAge,
        uploadTime: `${c.uploadHour}:00 KST`,
      })),
    };
  }
}
