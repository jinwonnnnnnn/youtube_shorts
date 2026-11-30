import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { YoutubeService } from '../youtube/youtube.service';
import { WorldContentService } from './world-content.service';
import { WorldService } from './world.service';

// 어라운드월드 후보 (12/01 사용자 요청): 해외 유튜브 인기 쇼츠를 찾아 목록에 올림 →
// 사용자가 원작자에게 DM으로 허락받고 "허락받았어요" 체크 → 그 영상으로 더빙·자막 제작 후 업로드
// 허락 전에는 영상을 내려받지 않음 (링크·썸네일만 표시)
const MIN_VIEWS = 100_000;

@Injectable()
export class WorldCandidatesService {
  private readonly logger = new Logger(WorldCandidatesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly youtube: YoutubeService,
    private readonly content: WorldContentService,
    private readonly world: WorldService,
  ) {}

  list() {
    return this.prisma.worldCandidate.findMany({ orderBy: [{ createdAt: 'desc' }], take: 60 });
  }

  // 매일 09:00 KST (= 00:00 UTC) 새 후보 찾기
  @Cron('0 0 * * *', { timeZone: 'UTC' })
  async scheduledDiscover() {
    await this.discover().catch((e) => this.logger.warn(`[world] 후보 찾기 실패: ${e.message}`));
  }

  // Claude 검색어 → 해외 쇼츠 검색(조회수순) → 10만+ 조회수, 이미 있는 영상 제외, 검색어당 2개, 총 limit개
  async discover(limit = 10): Promise<{ added: number }> {
    const existing = await this.prisma.worldCandidate.findMany({ select: { videoUrl: true, title: true } });
    const seen = new Set(existing.map((c) => c.videoUrl));
    const keywords = (await this.content.keywords(existing.map((c) => c.title).slice(0, 40))).slice(0, 6); // 검색 1회 = API 100 유닛
    let added = 0;
    for (const kw of keywords) {
      if (added >= limit) break;
      const found = (await this.youtube.searchForeignShorts(kw)).filter((v) => v.views >= MIN_VIEWS);
      let perKw = 0;
      for (const v of found) {
        const videoUrl = `https://www.youtube.com/shorts/${v.id}`;
        if (seen.has(videoUrl) || perKw >= 2 || added >= limit) continue;
        await this.prisma.worldCandidate.create({
          data: { videoUrl, title: v.title, channelTitle: v.channelTitle, channelUrl: `https://www.youtube.com/channel/${v.channelId}`, thumbnailUrl: v.thumb, views: v.views, keyword: kw },
        });
        seen.add(videoUrl);
        perKw++;
        added++;
      }
    }
    this.logger.log(`[world] 후보 ${added}개 추가 (검색어: ${keywords.join(', ')})`);
    return { added };
  }

  async reject(id: string) {
    return this.prisma.worldCandidate.update({ where: { id }, data: { status: 'REJECTED' } });
  }

  // "허락받았어요" → 제작 시작 (수 분 걸려 백그라운드로, 상태는 목록에서 확인)
  async permit(id: string): Promise<{ started: boolean; error?: string }> {
    const c = await this.prisma.worldCandidate.findUnique({ where: { id } });
    if (!c) return { started: false, error: '후보 없음' };
    if (c.status === 'MAKING' || c.status === 'USED') return { started: false, error: `이미 ${c.status === 'USED' ? '업로드됨' : '제작 중'}` };
    await this.prisma.worldCandidate.update({ where: { id }, data: { status: 'MAKING', error: null } });
    void this.world
      .runFromUrl({ url: c.videoUrl, credit: `${c.channelTitle} (${c.channelUrl})`, note: c.title, permission: true })
      .then((r) => this.prisma.worldCandidate.update({
        where: { id },
        data: r.success ? { status: 'USED', uploadUrl: r.url } : { status: 'FAILED', error: r.error?.slice(0, 500) },
      }))
      .catch((e) => this.prisma.worldCandidate.update({ where: { id }, data: { status: 'FAILED', error: String(e?.message ?? e).slice(0, 500) } }));
    return { started: true };
  }
}
