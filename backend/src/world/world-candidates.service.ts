import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import * as https from 'https';
import { PrismaService } from '../prisma/prisma.service';
import { YoutubeService } from '../youtube/youtube.service';
import { CHANNELS } from '../channels';
import { WorldContentService } from './world-content.service';
import { WorldService, type WorldResult } from './world.service';

// 어라운드월드 후보 (12/01 사용자 요청)
// 매일 09:00 KST: 해외 유튜브 인기 쇼츠 검색 → 공개 정보(썸네일·원제목·설명)로 한국어 제목·대본 초안 → Discord로 알림
//   (원작자 채널 링크 = DM용, "허락받음 체크" 링크 = 확인 페이지에서 버튼 한 번)
// 매일 19:00 KST: 허락받음 체크된 후보 1개 업로드 (없으면 커먼즈 자동 영상)
// 허락 체크 전에는 영상을 내려받지 않음
const MIN_VIEWS = 100_000;
const PUBLIC_BASE = 'https://youtube-shorts-jw.fly.dev';

@Injectable()
export class WorldCandidatesService {
  private readonly logger = new Logger(WorldCandidatesService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly youtube: YoutubeService,
    private readonly content: WorldContentService,
    private readonly world: WorldService,
  ) {}

  list() {
    return this.prisma.worldCandidate.findMany({ orderBy: [{ createdAt: 'desc' }], take: 60 });
  }

  // ─── 후보 찾기 + 초안 + Discord 알림 — 매일 09:00 KST (= 00:00 UTC) ───
  @Cron('0 0 * * *', { timeZone: 'UTC' })
  async scheduledDiscover() {
    await this.discover().catch((e) => this.logger.warn(`[world] 후보 찾기 실패: ${e.message}`));
  }

  async discover(limit = 6): Promise<{ added: number }> {
    if (!this.youtube.hasChannel('world')) return { added: 0 };
    const existing = await this.prisma.worldCandidate.findMany({ select: { videoUrl: true, title: true, draftTitle: true } });
    const uploaded = await this.prisma.upload.findMany({ where: { channel: 'world' }, select: { title: true } });
    const avoid = [...uploaded.map((u) => u.title), ...existing.map((c) => c.draftTitle ?? '')].filter(Boolean);
    const seen = new Set(existing.map((c) => c.videoUrl));
    // 주제 3개 무작위 × 검색어 → 주제를 번갈아 6개만 검색 (검색 1회 = API 100 유닛)
    const keywords = (await this.content.topicKeywords(existing.map((c) => c.title).slice(0, 40))).slice(0, 6);
    const created: string[] = [];
    for (const { topic, q: kw } of keywords) {
      if (created.length >= limit) break;
      const found = (await this.youtube.searchForeignShorts(kw)).filter((v) => v.views >= MIN_VIEWS);
      let perKw = 0;
      for (const v of found) {
        const videoUrl = `https://www.youtube.com/shorts/${v.id}`;
        if (seen.has(videoUrl) || perKw >= 2 || created.length >= limit) continue;
        seen.add(videoUrl);
        // 한국어 초안 (실패해도 후보는 저장 — 대시보드에서 직접 작성 가능)
        const thumb = v.thumb ? await this.content.fetchImage(v.thumb).catch(() => null) : null;
        const draft = await this.content.draftFromMeta(thumb, { title: v.title, description: v.description }, avoid).catch((e) => {
          this.logger.warn(`[world] 초안 실패 "${v.title}": ${e instanceof Error ? e.message : e}`);
          return null;
        });
        if (draft) avoid.push(draft.title);
        const c = await this.prisma.worldCandidate.create({
          data: {
            videoUrl, title: v.title, channelTitle: v.channelTitle, channelUrl: `https://www.youtube.com/channel/${v.channelId}`,
            thumbnailUrl: v.thumb, views: v.views, keyword: `${topic}: ${kw}`, sourceDescription: v.description,
            draftTitle: draft?.title, draftScript: draft?.script, draftDescription: draft?.description, draftTags: draft?.tags ?? [],
          },
        });
        created.push(c.id);
        perKw++;
      }
    }
    this.logger.log(`[world] 후보 ${created.length}개 추가 (검색어: ${keywords.map((k) => `${k.topic}/${k.q}`).join(', ')})`);
    if (created.length) await this.notifyDiscord(created);
    return { added: created.length };
  }

  // ─── 19:00 KST (= 10:00 UTC) 업로드: 허락받은 후보 우선, 없으면 커먼즈 자동 ───
  @Cron('0 10 * * *', { timeZone: 'UTC' })
  async scheduledUpload() {
    if (/^(0|false|off)$/i.test(this.config.get<string>('WORLD_AUTO_UPLOAD') ?? '')) return;
    const next = await this.prisma.worldCandidate.findFirst({
      where: { permitted: true, status: { in: ['PENDING', 'FAILED'] } },
      orderBy: { updatedAt: 'asc' },
    });
    if (next) await this.upload(next.id);
    else await this.world.run();
  }

  // 허락받은 후보 1개 제작·업로드 (초안 그대로 사용)
  async upload(id: string): Promise<WorldResult> {
    const c = await this.prisma.worldCandidate.findUnique({ where: { id } });
    if (!c) return { success: false, error: '후보 없음' };
    if (!c.permitted) return { success: false, error: '원작자 허락 체크가 필요합니다' };
    if (c.status === 'MAKING' || c.status === 'USED') return { success: false, error: '이미 제작 중이거나 업로드됨' };
    await this.prisma.worldCandidate.update({ where: { id }, data: { status: 'MAKING', error: null } });
    const preset = c.draftTitle && c.draftScript
      ? { title: c.draftTitle, script: c.draftScript, description: c.draftDescription ?? '', tags: c.draftTags }
      : undefined;
    const r = await this.world
      .runFromUrl({ url: c.videoUrl, credit: `${c.channelTitle} (${c.channelUrl})`, note: c.title, permission: true, preset })
      .catch((e): WorldResult => ({ success: false, error: String(e?.message ?? e) }));
    await this.prisma.worldCandidate.update({
      where: { id },
      data: r.success ? { status: 'USED', uploadUrl: r.url } : { status: 'FAILED', error: r.error?.slice(0, 500) },
    });
    return r;
  }

  // 대시보드에서 허락 체크·초안 수정
  async update(id: string, body: { permitted?: boolean; draftTitle?: string; draftScript?: string }) {
    const data: { permitted?: boolean; draftTitle?: string; draftScript?: string } = {};
    if (typeof body.permitted === 'boolean') data.permitted = body.permitted;
    if (typeof body.draftTitle === 'string') data.draftTitle = body.draftTitle.trim().slice(0, 60);
    if (typeof body.draftScript === 'string') data.draftScript = body.draftScript.trim();
    return this.prisma.worldCandidate.update({ where: { id }, data });
  }

  async reject(id: string) {
    return this.prisma.worldCandidate.update({ where: { id }, data: { status: 'REJECTED' } });
  }

  // ─── Discord 링크용 서명 (링크를 아는 사람만 체크 가능, 서버 비밀값에서 파생 — 별도 시크릿 불필요) ───
  token(id: string, action: 'permit' | 'reject'): string {
    const key = `${this.config.get<string>('YOUTUBE_CLIENT_SECRET') ?? ''}:world-candidate`;
    return crypto.createHmac('sha256', key).update(`${action}:${id}`).digest('hex').slice(0, 24);
  }

  verify(id: string, action: 'permit' | 'reject', t: string): boolean {
    const want = this.token(id, action);
    return typeof t === 'string' && t.length === want.length && crypto.timingSafeEqual(Buffer.from(t), Buffer.from(want));
  }

  async queuePosition(id: string): Promise<number> {
    const q = await this.prisma.worldCandidate.findMany({
      where: { permitted: true, status: { in: ['PENDING', 'FAILED'] } }, orderBy: { updatedAt: 'asc' }, select: { id: true },
    });
    return q.findIndex((x) => x.id === id) + 1;
  }

  findOne(id: string) {
    return this.prisma.worldCandidate.findUnique({ where: { id } });
  }

  private async notifyDiscord(ids: string[]): Promise<void> {
    const webhookUrl = this.config.get<string>('DISCORD_WEBHOOK_URL');
    if (!webhookUrl) return;
    const list = await this.prisma.worldCandidate.findMany({ where: { id: { in: ids } }, orderBy: { createdAt: 'asc' } });
    const fmt = (n: number) => (n >= 10_000 ? `${Math.round(n / 1000) / 10}만` : n.toLocaleString());
    const embeds = list.slice(0, 10).map((c, i) => ({
      title: `${i + 1}. ${c.draftTitle ?? c.title}`.slice(0, 250),
      url: c.videoUrl,
      description: [
        `원본: ${c.title.slice(0, 120)} · 조회수 ${fmt(c.views)}`,
        `원작자: [${c.channelTitle}](${c.channelUrl}) ← DM으로 허락 요청`,
        c.draftScript ? `\n대본 초안: ${c.draftScript.slice(0, 300)}` : '',
        `\n**[✅ 허락받음 체크](${PUBLIC_BASE}/world/c/${c.id}/permit?t=${this.token(c.id, 'permit')})** · [제외](${PUBLIC_BASE}/world/c/${c.id}/reject?t=${this.token(c.id, 'reject')})`,
      ].filter(Boolean).join('\n').slice(0, 4000),
      thumbnail: c.thumbnailUrl ? { url: c.thumbnailUrl } : undefined,
      color: 0x3987e5,
    }));
    const payload = JSON.stringify({
      content: `🌍 **${CHANNELS.world.name} 후보 ${list.length}개** — 원작자에게 허락받으면 "허락받음 체크"를 눌러주세요. 체크된 영상은 19:00에 하나씩 올라가요.`,
      embeds,
    });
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
