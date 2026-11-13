import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { ContentService } from '../content/content.service';
import { CommunityService } from '../community/community.service';
import { CandidateStatus, StoryCandidate } from '@prisma/client';

@Injectable()
export class CandidatesService {
  private readonly logger = new Logger(CandidatesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly content: ContentService,
    private readonly community: CommunityService,
  ) {}

  // 후보 자동 보충 — 매일 05:00 KST (20:00 UTC). 승인 대기(APPROVED) 후보 4개 미만일 때만 10개 생성.
  @Cron('0 20 * * *', { timeZone: 'UTC' })
  async weeklyGenerate() {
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
      this.community.getTextStories().catch(() => []),
    ]);
    const realTexts = textStories.map((s) => ({ text: `${s.title}. ${s.body}`, sourceUrl: s.url, source: s.source }));
    const candidates = await this.content.collectStoryCandidates(realTexts, zzalImages, topN);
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
    const next = await this.prisma.storyCandidate.findFirst({
      where: { status: 'APPROVED' },
      orderBy: { createdAt: 'asc' },
    });
    if (!next) return null;
    await this.prisma.storyCandidate.update({
      where: { id: next.id },
      data: { status: 'USED', usedAt: new Date() },
    });
    return next;
  }

  async countApproved(): Promise<number> {
    return this.prisma.storyCandidate.count({ where: { status: 'APPROVED' } });
  }

  // 모음 모드용 — 승인된 후보 중 오래된 순 N개를 꺼내 USED로 마킹
  async takeNextApprovedBatch(n: number): Promise<StoryCandidate[]> {
    const picks = await this.prisma.storyCandidate.findMany({
      where: { status: 'APPROVED' },
      orderBy: { createdAt: 'asc' },
      take: n,
    });
    if (picks.length === 0) return [];
    await this.prisma.storyCandidate.updateMany({
      where: { id: { in: picks.map((p) => p.id) } },
      data: { status: 'USED', usedAt: new Date() },
    });
    return picks;
  }
}
