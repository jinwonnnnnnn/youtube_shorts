import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { ContentService } from '../content/content.service';
import { CommunityService, CommunityStory } from '../community/community.service';
import { AnalyticsService } from '../analytics/analytics.service';
import { CandidateStatus, StoryCandidate } from '@prisma/client';
import { TEXT_SOURCES, UsedContext, normUrl, splitQueue, textKey } from './dedupe';

@Injectable()
export class CandidatesService {
  private readonly logger = new Logger(CandidatesService.name);

  // ─── 중복 소재 방지 (판별 로직은 ./dedupe.ts — 단위 테스트 대상) ─────────────
  // 업로드(게시 + 저조정리로 삭제된 것 포함)·사용된 후보 = "이미 쓴 소재"
  // includeQueue=true면 대기/승인/거절 후보까지 포함 (새 후보 생성 시 큐와도 겹치지 않게)
  private async usedContext(includeQueue = false): Promise<UsedContext> {
    const [uploads, cands] = await Promise.all([
      this.prisma.upload.findMany({
        where: { status: { in: ['PUBLISHED', 'DELETED'] } },
        select: { sourceUrl: true, title: true },
      }),
      this.prisma.storyCandidate.findMany({
        where: includeQueue ? undefined : { status: 'USED' },
        select: { sourceUrl: true, source: true, storyText: true, title: true },
      }),
    ]);
    const urls = new Set(uploads.map((u) => normUrl(u.sourceUrl)).filter(Boolean));
    const keys = new Set<string>();
    const titles = uploads.map((u) => u.title).filter(Boolean);
    for (const c of cands) {
      if (TEXT_SOURCES.has(c.source ?? '')) urls.add(normUrl(c.sourceUrl));
      const k = textKey(c.storyText);
      if (k.length >= 20) keys.add(k);
      if (c.title) titles.push(c.title);
    }
    return { urls, keys, titles };
  }

  // 스케줄러 직접 생성 경로에서도 사용 — 이미 업로드한 텍스트 썰 URL 제외
  async filterUnusedTexts<T extends { url: string }>(stories: T[]): Promise<T[]> {
    const { urls } = await this.usedContext();
    const out = stories.filter((s) => !urls.has(normUrl(s.url)));
    if (out.length < stories.length) this.logger.log(`[중복방지] 이미 쓴 텍스트 썰 ${stories.length - out.length}개 제외`);
    return out;
  }

  constructor(
    private readonly prisma: PrismaService,
    private readonly content: ContentService,
    private readonly community: CommunityService,
    private readonly analytics: AnalyticsService,
  ) {}

  // 후보 자동 보충 — 매일 05:00 KST (20:00 UTC). 승인 대기(APPROVED) 후보 4개 미만일 때만 10개 생성.
  @Cron('0 20 * * *', { timeZone: 'UTC' })
  async weeklyGenerate() {
    await this.rejectQueuedDuplicates().catch((e) => this.logger.warn(`큐 중복 정리 실패: ${e.message}`));
    const approved = await this.prisma.storyCandidate.count({ where: { status: 'APPROVED' } });
    if (approved >= 4) {
      this.logger.log(`후보 보충 스킵 (승인 대기 ${approved}개)`);
      return;
    }
    await this.generate(10).catch((e) => this.logger.warn(`후보 보충 실패: ${e.message}`));
  }

  // 실제 썰 소스에서 후보 N개를 뽑아 PENDING으로 저장
  async generate(topN = 7): Promise<StoryCandidate[]> {
    this.logger.log('콘텐츠 후보 생성 시작...');
    const [zzalImages, textStories] = await Promise.all([
      this.community.getZzalImages().catch(() => []),
      this.community.getTextStories().catch(() => [] as CommunityStory[]),
    ]);
    const ctx = await this.usedContext(true);
    const freshTexts = textStories.filter((s) => !ctx.urls.has(normUrl(s.url)));
    if (freshTexts.length < textStories.length) {
      this.logger.log(`[중복방지] 이미 쓴 텍스트 썰 ${textStories.length - freshTexts.length}개 제외`);
    }
    const realTexts = freshTexts.map((s) => ({ text: `${s.title}. ${s.body}`, sourceUrl: s.url, source: s.source }));
    // 의미상 중복 방지: 기존 제목(최근 80개)을 선별 프롬프트에 전달
    const usedTitles = [...new Set(ctx.titles)].slice(-80).reverse();
    // 분석 에이전트 결과(제목 패턴·지침)를 선별에 반영 — 피드백 루프
    const insight = this.analytics.getInsight();
    const hints = [insight?.promptHints, ...(insight?.titlePatterns ?? []).map((p) => `- 제목 패턴: ${p}`)].filter(Boolean).join('\n');
    const picked = await this.content.collectStoryCandidates(realTexts, zzalImages, topN, usedTitles, hints);
    // URL·본문 키·제목 유사도로 기존 소재·이번 배치 내 중복 제거
    const { keep: candidates } = splitQueue(picked, ctx);
    if (candidates.length < picked.length) this.logger.log(`[중복방지] 기존과 같은 썰 후보 ${picked.length - candidates.length}개 제외`);
    if (candidates.length === 0) {
      this.logger.warn('생성된 후보 없음');
      return [];
    }
    const created = await Promise.all(
      candidates.map((c) =>
        this.prisma.storyCandidate.create({
          data: {
            title: c.title,
            summary: c.summary,
            storyText: c.storyText,
            sourceUrl: c.sourceUrl,
            source: c.source,
            // 기본 승인 — 사용자가 거절하지 않으면 자동 업로드 대상
            status: 'APPROVED',
          },
        }),
      ),
    );
    this.logger.log(`후보 ${created.length}개 저장 완료`);
    await this.rejectQueuedDuplicates().catch((e) => this.logger.warn(`큐 중복 정리 실패: ${e.message}`));
    return created;
  }

  // 목록 (status 필터 옵션)
  async list(status?: CandidateStatus): Promise<StoryCandidate[]> {
    return this.prisma.storyCandidate.findMany({
      where: status ? { status } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async setStatus(id: string, status: CandidateStatus): Promise<StoryCandidate> {
    return this.prisma.storyCandidate.update({ where: { id }, data: { status } });
  }

  async delete(id: string): Promise<void> {
    await this.prisma.storyCandidate.delete({ where: { id } });
  }

  // 아직 업로드 안 된 후보(USED 제외) 전부 삭제
  async clearPending(): Promise<{ deleted: number }> {
    const r = await this.prisma.storyCandidate.deleteMany({ where: { status: { not: 'USED' } } });
    this.logger.log(`후보 ${r.count}개 삭제(클리어)`);
    return { deleted: r.count };
  }

  // 승인된 후보 중 가장 오래된 것 1개 꺼내 USED로 마킹 (스케줄러가 사용)
  async takeNextApproved(): Promise<StoryCandidate | null> {
    const [next] = await this.takeNextApprovedBatch(1);
    return next ?? null;
  }

  async countApproved(): Promise<number> {
    return this.prisma.storyCandidate.count({ where: { status: 'APPROVED' } });
  }

  // 큐를 오래된 순으로 훑어 이미 쓴 소재·큐 내 후순위 중복 분리 (판별: dedupe.splitQueue)
  private async splitQueueByStatus(statuses: CandidateStatus[]): Promise<{ keep: StoryCandidate[]; dups: StoryCandidate[] }> {
    const queue = await this.prisma.storyCandidate.findMany({
      where: { status: { in: statuses } },
      orderBy: { createdAt: 'asc' },
    });
    if (queue.length === 0) return { keep: [], dups: [] };
    return splitQueue(queue, await this.usedContext(false));
  }

  // 큐에 쌓인 중복 후보를 REJECTED 처리 — 후보 생성 직후·매일 보충 크론·수동(POST /candidates/dedupe) 실행
  // (11/14: 수정 전에 쌓인 중복이 대시보드에 "업로드 예정"으로 보이던 문제)
  async rejectQueuedDuplicates(): Promise<{ rejected: number; titles: string[] }> {
    const { dups } = await this.splitQueueByStatus(['APPROVED', 'PENDING']);
    if (dups.length > 0) {
      await this.prisma.storyCandidate.updateMany({ where: { id: { in: dups.map((d) => d.id) } }, data: { status: 'REJECTED' } });
      this.logger.log(`[중복방지] 큐의 중복 후보 ${dups.length}개 자동 거절: ${dups.map((d) => d.title).join(' / ')}`);
    }
    return { rejected: dups.length, titles: dups.map((d) => d.title) };
  }

  // 모음 모드용 — 승인된 후보 중 오래된 순 N개를 꺼내 USED로 마킹 (중복 정리 후)
  async takeNextApprovedBatch(n: number): Promise<StoryCandidate[]> {
    await this.rejectQueuedDuplicates();
    const { keep } = await this.splitQueueByStatus(['APPROVED']);
    const picks = keep.slice(0, n);
    if (picks.length === 0) return [];
    await this.prisma.storyCandidate.updateMany({
      where: { id: { in: picks.map((p) => p.id) } },
      data: { status: 'USED', usedAt: new Date() },
    });
    return picks;
  }
}
