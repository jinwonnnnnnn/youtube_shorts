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
import { WorldVideoService } from './world-video.service';
import { sourceOf, youtubeDuplicate } from './source';
import { titleSimilarity } from '../candidates/dedupe';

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
    private readonly worldVideo: WorldVideoService,
  ) {}

  list() {
    return this.prisma.worldCandidate.findMany({ orderBy: [{ createdAt: 'desc' }], take: 60 });
  }

  // ─── 유튜브 후보 자동 찾기 — 12/05부터 기본 꺼짐 ───
  // 유튜브에 있는 영상은 재업로드로 판정돼 노출 0(12/03·12/04) → 틱톡·인스타·더우인 링크를 직접 등록(addByUrl)하는 방식으로 전환
  // 다시 켜기: fly secrets set WORLD_YT_DISCOVER=on
  @Cron('0 0 * * *', { timeZone: 'UTC' })
  async scheduledDiscover() {
    if (!/^(1|true|on)$/i.test(this.config.get<string>('WORLD_YT_DISCOVER') ?? '')) return;
    await this.discover().catch(async (e) => {
      this.logger.warn(`[world] 후보 찾기 실패: ${e.message}`);
      await this.alert('⚠️ 어라운드월드 후보 찾기 실패', e.message);
    });
  }

  // 12/03 개선 (사용자: "재밌는 게 없고 비슷한 게 중복"):
  //  - 검색어 10개 × 상위 2개로 후보 풀(~20) → Claude가 썸네일 보고 재밌고 서로 다른 소재 최대 6개 선택 (예전: 검색어당 2개를 그대로 저장 → 같은 소재 짝)
  //  - 이전에 쓴 검색어(소재)는 다시 안 씀, 방송사·대형 채널 제외(youtube.searchForeignShorts)
  async discover(limit = 6): Promise<{ added: number }> {
    if (!this.youtube.hasChannel('world')) return { added: 0 };
    const existing = await this.prisma.worldCandidate.findMany({ select: { videoUrl: true, title: true, draftTitle: true, keyword: true } });
    const uploaded = await this.prisma.upload.findMany({ where: { channel: 'world' }, select: { title: true } });
    const avoid = [...uploaded.map((u) => u.title), ...existing.map((c) => c.draftTitle ?? '')].filter(Boolean);
    const seen = new Set(existing.map((c) => c.videoUrl));
    const usedKw = new Set(existing.map((c) => (c.keyword ?? '').split(': ').pop()!.toLowerCase().trim()).filter(Boolean));
    // 이미 다룬 소재(검색어·원제목)는 Claude에게도 알려 새 소재로
    const keywords = (await this.content.topicKeywords([...usedKw, ...existing.map((c) => c.title)].slice(0, 60)))
      .filter((k) => !usedKw.has(k.q.toLowerCase().trim()))
      .slice(0, 10); // 검색 1회 = API 100 유닛 → 하루 1,000 (한도 10,000)

    // 1. 후보 풀
    type Found = Awaited<ReturnType<YoutubeService['searchForeignShorts']>>[number] & { topic: string; kw: string };
    const pool: Found[] = [];
    for (const { topic, q: kw } of keywords) {
      const found = (await this.youtube.searchForeignShorts(kw))
        .filter((v) => v.views >= MIN_VIEWS && !seen.has(`https://www.youtube.com/shorts/${v.id}`) && !pool.some((p) => p.id === v.id))
        .slice(0, 2);
      pool.push(...found.map((v) => ({ ...v, topic, kw })));
    }
    if (!pool.length) {
      this.logger.warn(`[world] 후보 풀 0개 (검색어: ${keywords.map((k) => k.q).join(', ')})`);
      return { added: 0 };
    }

    // 2. Claude가 재밌고 서로 다른 소재로 선택 (같은 검색어에서 2개는 금지)
    const thumbs = await Promise.all(pool.map((v) => (v.thumb ? this.content.fetchImage(v.thumb).catch(() => null) : null)));
    // 이미 대기 중인 후보 소재도 알려줘서 같은 소재(예: 터키 아이스크림 재등장) 방지
    const pending = await this.prisma.worldCandidate.findMany({ where: { status: { in: ['PENDING', 'MAKING'] } }, select: { title: true, draftTitle: true } });
    const ranked = await this.content.rankCandidates(
      pool.map((v, i) => ({ title: v.title, channelTitle: v.channelTitle, views: v.views, thumb: thumbs[i] })),
      limit,
      [...pending.map((p) => p.draftTitle ?? p.title), ...uploaded.map((u) => u.title)],
    );
    const picked: number[] = [];
    for (const i of ranked) if (!picked.some((j) => pool[j].kw === pool[i].kw)) picked.push(i);

    // 3. 한국어 초안 + 저장
    const created: string[] = [];
    for (const i of picked) {
      const v = pool[i];
      const videoUrl = `https://www.youtube.com/shorts/${v.id}`;
      const draft = await this.content.draftFromMeta(thumbs[i], { title: v.title, description: v.description }, avoid).catch((e) => {
        this.logger.warn(`[world] 초안 실패 "${v.title}": ${e instanceof Error ? e.message : e}`);
        return null;
      });
      if (draft) avoid.push(draft.title);
      const c = await this.prisma.worldCandidate.create({
        data: {
          videoUrl, title: v.title, channelTitle: v.channelTitle, channelUrl: `https://www.youtube.com/channel/${v.channelId}`,
          thumbnailUrl: v.thumb, views: v.views, keyword: `${v.topic}: ${v.kw}`, sourceDescription: v.description,
          draftTitle: draft?.title, draftScript: draft?.script, draftDescription: draft?.description, draftTags: draft?.tags ?? [],
        },
      });
      created.push(c.id);
    }
    this.logger.log(`[world] 후보 ${created.length}개 추가 (풀 ${pool.length}개, 검색어: ${keywords.map((k) => `${k.topic}/${k.q}`).join(', ')})`);
    if (created.length) await this.notifyDiscord(created);
    return { added: created.length };
  }

  // ─── 19:00 KST (= 10:00 UTC) 업로드: 허락받은 후보 우선, 없으면 커먼즈 자동 ───
  @Cron('0 10 * * *', { timeZone: 'UTC' })
  async scheduledUpload() {
    if (/^(0|false|off)$/i.test(this.config.get<string>('WORLD_AUTO_UPLOAD') ?? '')) return;
    const next = await this.prisma.worldCandidate.findFirst({
      where: { permitted: true, status: { in: ['PENDING', 'FAILED'] } },
      orderBy: { permittedAt: 'asc' },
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
    const data: { permitted?: boolean; permittedAt?: Date | null; draftTitle?: string; draftScript?: string } = {};
    if (typeof body.permitted === 'boolean') {
      const cur = await this.prisma.worldCandidate.findUnique({ where: { id }, select: { permitted: true } });
      data.permitted = body.permitted;
      // 순서 = 처음 체크한 시각 (이미 체크된 걸 다시 체크해도 순서 유지)
      if (body.permitted && !cur?.permitted) data.permittedAt = new Date();
      if (!body.permitted) data.permittedAt = null;
    }
    if (typeof body.draftTitle === 'string') data.draftTitle = body.draftTitle.trim().slice(0, 60);
    if (typeof body.draftScript === 'string') data.draftScript = body.draftScript.trim();
    return this.prisma.worldCandidate.update({ where: { id }, data });
  }

  // ─── 링크로 후보 추가 (틱톡·인스타·더우인 등 유튜브 밖 원본) ───
  // 메타데이터·썸네일로 한국어 초안 + 같은 영상이 유튜브에 이미 있는지 확인(있으면 경고)
  async addByUrl(url: string, note?: string): Promise<{ ok: boolean; error?: string; id?: string; riskNote?: string | null }> {
    const src = sourceOf(url);
    if (src === 'youtube') return { ok: false, error: '유튜브 영상은 재업로드로 판정돼 노출되지 않아요 — 틱톡·인스타·더우인 링크를 넣어주세요' };
    let meta: Awaited<ReturnType<WorldVideoService['probe']>>;
    try {
      meta = await this.worldVideo.probe(url);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return { ok: false, error: src === 'instagram' && /login|cookie|rate/i.test(msg) ? '인스타그램이 로그인을 요구해 영상 정보를 못 가져왔어요 (틱톡·더우인 링크는 가능)' : `영상 정보를 못 가져왔어요: ${msg.slice(-200)}` };
    }
    const videoUrl = meta.webpageUrl || url;
    if (await this.prisma.worldCandidate.findUnique({ where: { videoUrl } })) return { ok: false, error: '이미 등록된 영상이에요' };

    // 유튜브 중복 확인: 원제목·크리에이터로 검색
    const q = `${meta.title.replace(/#\S+/g, '').trim().slice(0, 80)} ${meta.uploader}`.trim();
    const dup = q ? youtubeDuplicate({ title: meta.title, uploader: meta.uploader }, await this.youtube.searchAny(q), titleSimilarity) : null;
    const riskNote = dup ? `유튜브에 이미 있을 수 있어요 (${dup.reason}): ${dup.channelTitle} — ${dup.url}` : null;

    const uploaded = await this.prisma.upload.findMany({ where: { channel: 'world' }, select: { title: true } });
    const thumb = meta.thumbnail ? await this.content.fetchImage(meta.thumbnail).catch(() => null) : null;
    const draft = await this.content.draftFromMeta(thumb, { title: meta.title, description: [meta.description, note].filter(Boolean).join('\n') }, uploaded.map((u) => u.title)).catch(() => null);
    const c = await this.prisma.worldCandidate.create({
      data: {
        videoUrl, title: meta.title || '(제목 없음)', channelTitle: meta.uploader || src, channelUrl: meta.uploaderUrl,
        thumbnailUrl: meta.thumbnail || null, views: meta.views, keyword: note ? `직접 추가: ${note.slice(0, 40)}` : '직접 추가',
        sourceDescription: meta.description, source: src, riskNote,
        draftTitle: draft?.title, draftScript: draft?.script, draftDescription: draft?.description, draftTags: draft?.tags ?? [],
      },
    });
    this.logger.log(`[world] 링크 후보 추가 (${src}): "${meta.title}"${riskNote ? ' ⚠️ 유튜브 중복 의심' : ''}`);
    return { ok: true, id: c.id, riskNote };
  }

  // 초안이 없는 대기 후보에 초안 다시 쓰기 (초안 실패분 복구)
  async redraftMissing(): Promise<{ filled: number }> {
    const missing = await this.prisma.worldCandidate.findMany({ where: { status: 'PENDING', draftScript: null } });
    let filled = 0;
    for (const c of missing) {
      const thumb = c.thumbnailUrl ? await this.content.fetchImage(c.thumbnailUrl).catch(() => null) : null;
      const d = await this.content.draftFromMeta(thumb, { title: c.title, description: c.sourceDescription ?? '' }, []).catch(() => null);
      if (!d) continue;
      await this.prisma.worldCandidate.update({ where: { id: c.id }, data: { draftTitle: d.title, draftScript: d.script, draftDescription: d.description, draftTags: d.tags } });
      filled++;
    }
    return { filled };
  }

  // 예약 순서 변경 — ids 순서대로 permittedAt을 다시 매김 (19:00 업로드 순서)
  async reorder(ids: string[]): Promise<{ ok: boolean }> {
    const base = Date.now() - ids.length * 1000; // 나중에 새로 예약한 건 이 뒤로
    for (let i = 0; i < ids.length; i++) {
      await this.prisma.worldCandidate.updateMany({ where: { id: ids[i], permitted: true }, data: { permittedAt: new Date(base + i * 1000) } });
    }
    return { ok: true };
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
      where: { permitted: true, status: { in: ['PENDING', 'FAILED'] } }, orderBy: { permittedAt: 'asc' }, select: { id: true },
    });
    return q.findIndex((x) => x.id === id) + 1;
  }

  findOne(id: string) {
    return this.prisma.worldCandidate.findUnique({ where: { id } });
  }

  private async alert(title: string, message: string): Promise<void> {
    const credit = /credit balance is too low/i.test(message);
    await this.postDiscord({ embeds: [{ title, color: 0xff4444,
      description: credit ? '💳 **Anthropic API 크레딧 부족** — console.anthropic.com → Plans & Billing에서 충전해 주세요' : message.slice(0, 1500) }] });
  }

  private async notifyDiscord(ids: string[]): Promise<void> {
    const webhookUrl = this.config.get<string>('DISCORD_WEBHOOK_URL');
    if (!webhookUrl) return;
    const list = await this.prisma.worldCandidate.findMany({ where: { id: { in: ids } }, orderBy: { createdAt: 'asc' } });
    const fmt = (n: number) =>
      n >= 100_000_000 ? `${Math.round(n / 10_000_000) / 10}억` : n >= 10_000 ? `${Math.round(n / 10_000).toLocaleString()}만` : n.toLocaleString();
    const embeds = list.slice(0, 10).map((c, i) => ({
      title: `${i + 1}. ${c.draftTitle ?? c.title}`.slice(0, 250),
      url: c.videoUrl,
      description: [
        `원본: ${c.title.slice(0, 120)} · 조회수 ${fmt(c.views)}`,
        `원작자: [${c.channelTitle}](${c.channelUrl}) ← DM으로 허락 요청`,
        c.draftScript ? `\n대본 초안: ${c.draftScript.slice(0, 300)}` : '',
        `\n**[📅 허락받음 → 업로드 예약](${PUBLIC_BASE}/world/c/${c.id}/permit?t=${this.token(c.id, 'permit')})** · [제외](${PUBLIC_BASE}/world/c/${c.id}/reject?t=${this.token(c.id, 'reject')})`,
      ].filter(Boolean).join('\n').slice(0, 4000),
      thumbnail: c.thumbnailUrl ? { url: c.thumbnailUrl } : undefined,
      color: 0x3987e5,
    }));
    await this.postDiscord({
      content: `🌍 **${CHANNELS.world.name} 후보 ${list.length}개** — 원작자에게 허락받으면 "업로드 예약"을 눌러주세요. 예약한 순서대로 매일 19:00에 하나씩 올라가요.`,
      embeds,
    });
  }

  private async postDiscord(body: unknown): Promise<void> {
    const webhookUrl = this.config.get<string>('DISCORD_WEBHOOK_URL');
    if (!webhookUrl) return;
    const payload = JSON.stringify(body);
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
