import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { ContentService } from '../content/content.service';
import { CommunityService, CommunityStory } from '../community/community.service';
import { CandidateStatus, StoryCandidate } from '@prisma/client';

@Injectable()
export class CandidatesService {
  private readonly logger = new Logger(CandidatesService.name);

  // ─── 중복 소재 방지 ──────────────────────────────────────────────────
  // 텍스트 썰(월드스토리뱅크·검색 결과 페이지)은 "URL 1개 = 썰 1개" → 이미 쓴 URL이면 같은 썰.
  // 짤 모음 페이지(네이버 블로그 등)는 URL 하나에 여러 썰이 있어 URL로 막으면 안 됨 → 본문 키로 판별.
  // (2026-11: 같은 월드스토리뱅크 글로 제목만 바꿔 3회 업로드된 사고 대응)
  private static readonly TEXT_SOURCES = new Set(['월드스토리뱅크', '검색']);

  static normUrl(u?: string | null): string {
    if (!u) return '';
    try {
      const url = new URL(u);
      const host = url.hostname.replace(/^(www|m)\./, '');
      return `${host}${url.pathname.replace(/\/+$/, '')}${url.search}`.toLowerCase();
    } catch {
      return u.trim().replace(/\/+$/, '').toLowerCase();
    }
  }

  // 본문 앞 60자(공백·문장부호 제거) — 같은 썰을 다른 제목으로 재사용하는 것 감지
  static textKey(t?: string | null): string {
    return (t ?? '').replace(/[\s\p{P}\p{S}]/gu, '').slice(0, 60);
  }

  private async usedSources(): Promise<{ urls: Set<string>; keys: Set<string> }> {
    const [uploads, cands] = await Promise.all([
      this.prisma.upload.findMany({
        where: { status: 'PUBLISHED', sourceUrl: { not: null } },
        select: { sourceUrl: true },
      }),
      this.prisma.storyCandidate.findMany({ select: { sourceUrl: true, source: true, storyText: true, status: true } }),
    ]);
    const urls = new Set(uploads.map((u) => CandidatesService.normUrl(u.sourceUrl)));
    for (const c of cands) {
      if (c.status === 'USED' && CandidatesService.TEXT_SOURCES.has(c.source ?? '')) urls.add(CandidatesService.normUrl(c.sourceUrl));
    }
    const keys = new Set(cands.map((c) => CandidatesService.textKey(c.storyText)).filter((k) => k.length >= 20));
    return { urls, keys };
  }

  // 스케줄러 직접 생성 경로에서도 사용 — 이미 업로드한 텍스트 썰 URL 제외
  async filterUnusedTexts<T extends { url: string }>(stories: T[]): Promise<T[]> {
    const { urls } = await this.usedSources();
    const out = stories.filter((s) => !urls.has(CandidatesService.normUrl(s.url)));
    if (out.length < stories.length) this.logger.log(`[중복방지] 이미 쓴 텍스트 썰 ${stories.length - out.length}개 제외`);
    return out;
  }

  // 승인 후보가 이미 쓴 소재인지 (큐에 남아 있던 중복 후보 방어)
  private isDuplicate(c: StoryCandidate, used: { urls: Set<string>; keys: Set<string> }, usedKeys: Set<string>): boolean {
    if (CandidatesService.TEXT_SOURCES.has(c.source ?? '') && used.urls.has(CandidatesService.normUrl(c.sourceUrl))) return true;
    const k = CandidatesService.textKey(c.storyText);
    return k.length >= 20 && usedKeys.has(k);
  }

  constructor(
    private readonly prisma: PrismaService,
    private readonly content: ContentService,
    private readonly community: CommunityService,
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
    const used = await this.usedSources();
    const freshTexts = textStories.filter((s) => !used.urls.has(CandidatesService.normUrl(s.url)));
    if (freshTexts.length < textStories.length) {
      this.logger.log(`[중복방지] 이미 쓴 텍스트 썰 ${textStories.length - freshTexts.length}개 제외`);
    }
    const realTexts = freshTexts.map((s) => ({ text: `${s.title}. ${s.body}`, sourceUrl: s.url, source: s.source }));
    // 의미상 중복 방지: 업로드된 영상 + 사용/대기 후보 제목을 선별 프롬프트에 전달
    const [titledUploads, titledCands] = await Promise.all([
      this.prisma.upload.findMany({ where: { status: 'PUBLISHED' }, orderBy: { createdAt: 'desc' }, take: 60, select: { title: true } }),
      this.prisma.storyCandidate.findMany({ where: { status: { in: ['USED', 'APPROVED', 'PENDING'] } }, orderBy: { createdAt: 'desc' }, take: 60, select: { title: true } }),
    ]);
    const usedTitles = [...new Set([...titledUploads, ...titledCands].map((x) => x.title).filter(Boolean))];
    const picked = await this.content.collectStoryCandidates(realTexts, zzalImages, topN, usedTitles);
    // 본문 키로 기존 후보(사용·대기·거절 포함)·이번 배치 내 중복 제거
    const seen = new Set(used.keys);
    const candidates = picked.filter((c) => {
      const k = CandidatesService.textKey(c.storyText);
      if (k.length >= 20 && seen.has(k)) return false;
      seen.add(k);
      return true;
    });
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

  // 모음 모드용 — 승인된 후보 중 오래된 순 N개를 꺼내 USED로 마킹
  // 큐(APPROVED/PENDING)를 오래된 순으로 훑어 "이미 쓴 소재" 또는 "큐 안의 앞선 후보와 같은 소재"를 분리
  private async splitQueue(statuses: CandidateStatus[]): Promise<{ keep: StoryCandidate[]; dups: StoryCandidate[] }> {
    const queue = await this.prisma.storyCandidate.findMany({
      where: { status: { in: statuses } },
      orderBy: { createdAt: 'asc' },
    });
    if (queue.length === 0) return { keep: [], dups: [] };
    const used = await this.usedSources();
    // 본문 키 비교 대상은 "이미 사용된" 후보 + 큐에서 먼저 살아남은 후보 (큐 전체와 비교하면 자기 자신도 중복 처리됨)
    const usedCands = await this.prisma.storyCandidate.findMany({ where: { status: 'USED' }, select: { storyText: true } });
    const usedKeys = new Set(usedCands.map((c) => CandidatesService.textKey(c.storyText)));
    const keep: StoryCandidate[] = [];
    const dups: StoryCandidate[] = [];
    for (const c of queue) {
      if (this.isDuplicate(c, used, usedKeys)) { dups.push(c); continue; }
      keep.push(c);
      if (CandidatesService.TEXT_SOURCES.has(c.source ?? '')) used.urls.add(CandidatesService.normUrl(c.sourceUrl));
      usedKeys.add(CandidatesService.textKey(c.storyText));
    }
    return { keep, dups };
  }

  // 큐에 쌓인 중복 후보를 REJECTED 처리 — 후보 생성 직후·매일 보충 크론·수동(POST /candidates/dedupe) 실행
  // (11/14: 수정 전에 쌓인 중복이 대시보드에 "업로드 예정"으로 보이던 문제)
  async rejectQueuedDuplicates(): Promise<{ rejected: number; titles: string[] }> {
    const { dups } = await this.splitQueue(['APPROVED', 'PENDING']);
    if (dups.length > 0) {
      await this.prisma.storyCandidate.updateMany({ where: { id: { in: dups.map((d) => d.id) } }, data: { status: 'REJECTED' } });
      this.logger.log(`[중복방지] 큐의 중복 후보 ${dups.length}개 자동 거절: ${dups.map((d) => d.title).join(' / ')}`);
    }
    return { rejected: dups.length, titles: dups.map((d) => d.title) };
  }

  async takeNextApprovedBatch(n: number): Promise<StoryCandidate[]> {
    await this.rejectQueuedDuplicates();
    const { keep } = await this.splitQueue(['APPROVED']);
    const picks = keep.slice(0, n);
    if (picks.length === 0) return [];
    await this.prisma.storyCandidate.updateMany({
      where: { id: { in: picks.map((p) => p.id) } },
      data: { status: 'USED', usedAt: new Date() },
    });
    return picks;
  }
}
