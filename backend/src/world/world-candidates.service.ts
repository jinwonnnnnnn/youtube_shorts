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
import { MEDIA_HANDLE, parseTikTokVideoUrl } from './tiktok';
import { titleSimilarity } from '../candidates/dedupe';

// 올인포월드 후보 (12/01 사용자 요청)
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
    // 12/05~ 기본: 틱톡 자동 후보. 유튜브 후보는 WORLD_YT_DISCOVER=on일 때만 (재업로드 판정 위험)
    if (!/^(1|true|on)$/i.test(this.config.get<string>('WORLD_YT_DISCOVER') ?? '')) {
      await this.discoverTikTok().catch(async (e) => {
        this.logger.warn(`[world] 틱톡 후보 찾기 실패: ${e.message}`);
        await this.alert('⚠️ 올인포월드 후보 찾기 실패', e.message);
      });
      return;
    }
    await this.discover().catch(async (e) => {
      this.logger.warn(`[world] 후보 찾기 실패: ${e.message}`);
      await this.alert('⚠️ 올인포월드 후보 찾기 실패', e.message);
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

  // ─── 12:00 KST (= 03:00 UTC) 커먼즈 1개 추가 — 12/07~12/09 3일만 (12/06 사용자: 3일 하루 2개 후 자동으로 1개) ───
  // 기간 연장: fly secrets set WORLD_NOON_UNTIL=YYYY-MM-DD (KST, 그날 포함) / 즉시 끄기: WORLD_NOON_UPLOAD=off
  @Cron('0 3 * * *', { timeZone: 'UTC' })
  async scheduledNoonUpload() {
    if (/^(0|false|off)$/i.test(this.config.get<string>('WORLD_AUTO_UPLOAD') ?? '')) return;
    if (/^(0|false|off)$/i.test(this.config.get<string>('WORLD_NOON_UPLOAD') ?? '')) return;
    const until = this.config.get<string>('WORLD_NOON_UNTIL') ?? '2026-12-09';
    const todayKst = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
    if (todayKst > until) return;
    await this.world.run();
  }

  // ─── 19:00 KST (= 10:00 UTC) 업로드: 허락받은 후보 우선, 없으면 커먼즈 자동 ───
  @Cron('0 10 * * *', { timeZone: 'UTC' })
  async scheduledUpload() {
    if (/^(0|false|off)$/i.test(this.config.get<string>('WORLD_AUTO_UPLOAD') ?? '')) return;
    const next = await this.prisma.worldCandidate.findFirst({
      where: { permitted: true, status: { in: ['PENDING', 'FAILED'] } },
      orderBy: { permittedAt: 'asc' },
    });
    if (next) {
      const r = await this.upload(next.id);
      // 업로드 직전 유튜브 중복으로 막히면 그날은 커먼즈로 대신 (12/15)
      if (!r.success && r.error?.startsWith('유튜브 중복')) await this.world.run();
    } else await this.world.run();
  }

  // 허락받은 후보 1개 제작·업로드 (초안 그대로 사용)
  async upload(id: string): Promise<WorldResult> {
    const c = await this.prisma.worldCandidate.findUnique({ where: { id } });
    if (!c) return { success: false, error: '후보 없음' };
    if (!c.permitted) return { success: false, error: '원작자 허락 체크가 필요합니다' };
    if (c.status === 'MAKING' || c.status === 'USED') return { success: false, error: '이미 제작 중이거나 업로드됨' };
    // 업로드 직전 유튜브 중복 재확인 — 후보 등록 후 다른 사람이 유튜브에 올렸을 수 있음 (12/14 새 채널 첫 틱톡 영상 조회 0)
    const q = `${c.title.replace(/#\S+/g, '').trim().slice(0, 80)} ${c.channelTitle}`.trim();
    const dup = q && !c.videoUrl.includes('youtube.com') ? youtubeDuplicate({ title: c.title, uploader: c.channelTitle }, await this.youtube.searchAny(q, 8), titleSimilarity) : null;
    if (dup) {
      const note = `업로드 직전 유튜브 중복 발견 (${dup.reason}): ${dup.channelTitle} — ${dup.url}`;
      await this.prisma.worldCandidate.update({ where: { id }, data: { status: 'FAILED', error: note, riskNote: note } });
      this.logger.warn(`[world] ${note}`);
      return { success: false, error: `유튜브 중복: ${dup.reason}` };
    }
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

  // ─── 틱톡 자동 후보 (12/05) ───────────────────────────────────────────
  // ① 주제 검색어로 Brave 검색(site:tiktok.com) → 영상 링크 → 크리에이터 자동 등록
  // ② 등록된 크리에이터의 최근 영상 확인
  // → 메타데이터(조회수·썸네일) → Claude가 재밌는 것 선별 → 유튜브에 이미 있으면 제외 → 초안 → 후보 (+ 전체 허락 크리에이터면 자동 예약)
  async discoverTikTok(limit = 6): Promise<{ added: number; creators: number }> {
    if (!this.youtube.hasChannel('world')) return { added: 0, creators: 0 };
    const MIN = 30_000;
    const existing = await this.prisma.worldCandidate.findMany({ select: { videoUrl: true, title: true, draftTitle: true, keyword: true } });
    const seen = new Set(existing.map((c) => c.videoUrl.replace(/\?.*$/, '')));
    const uploaded = await this.prisma.upload.findMany({ where: { channel: 'world' }, select: { title: true } });
    const avoid = [...uploaded.map((u) => u.title), ...existing.map((c) => c.draftTitle ?? '')].filter(Boolean);

    type Item = { url: string; handle: string; via: string };
    const items: Item[] = [];
    const push = (it: Item) => { const k = it.url.replace(/\?.*$/, ''); if (!seen.has(k) && !items.some((x) => x.url === k) && !MEDIA_HANDLE.test(it.handle)) items.push({ ...it, url: k }); };

    // ① 검색
    const kws = (await this.content.topicKeywords(existing.map((c) => c.title).slice(0, 40))).slice(0, 6);
    let newCreators = 0;
    for (const k of kws) {
      const urls = await this.braveTikTok(k.q);
      for (const u of urls.slice(0, 3)) {
        const v = parseTikTokVideoUrl(u);
        if (!v) continue;
        push({ url: v.url, handle: v.handle, via: `${k.topic}: ${k.q}` });
        const r = await this.prisma.worldCreator.upsert({
          where: { platform_handle: { platform: 'tiktok', handle: v.handle } },
          update: {},
          create: { handle: v.handle, profileUrl: `https://www.tiktok.com/@${v.handle}`, foundVia: `${k.topic}: ${k.q}` },
        });
        if (Date.now() - r.createdAt.getTime() < 60_000) newCreators++;
      }
      await new Promise((r) => setTimeout(r, 1100)); // Brave 초당 1회
    }

    // ② 등록 크리에이터 최근 영상 (오래 확인 안 한 순 10명)
    const creators = await this.prisma.worldCreator.findMany({ where: { active: true }, orderBy: [{ lastCheckedAt: { sort: 'asc', nulls: 'first' } }], take: 10 });
    for (const cr of creators) {
      const vids = await this.worldVideo.listProfile(cr.profileUrl, 10).catch((): { url: string; views: number; title: string }[] => []);
      vids.filter((v) => v.views >= MIN).sort((a, b) => b.views - a.views).slice(0, 2)
        .forEach((v) => push({ url: v.url, handle: cr.handle, via: `구독: @${cr.handle}` }));
      await this.prisma.worldCreator.update({ where: { id: cr.id }, data: { lastCheckedAt: new Date() } });
    }

    // 메타데이터 (최대 24개)
    const pool: (Item & Awaited<ReturnType<WorldVideoService['probe']>>)[] = [];
    for (const it of items.slice(0, 24)) {
      const m = await this.worldVideo.probe(it.url).catch(() => null);
      if (m && m.views >= MIN) pool.push({ ...it, ...m });
    }
    if (!pool.length) {
      this.logger.warn(`[world] 틱톡 후보 풀 0개 (링크 ${items.length}개)`);
      return { added: 0, creators: newCreators };
    }

    // 선별 (대기 중 소재와 겹치지 않게)
    const thumbs = await Promise.all(pool.map((p) => (p.thumbnail ? this.content.fetchImage(p.thumbnail).catch(() => null) : null)));
    const pending = await this.prisma.worldCandidate.findMany({ where: { status: { in: ['PENDING', 'MAKING'] } }, select: { title: true, draftTitle: true } });
    const ranked = await this.content.rankCandidates(
      pool.map((p, i) => ({ title: p.title, channelTitle: p.uploader || p.handle, views: p.views, thumb: thumbs[i] })),
      limit + 3,
      [...pending.map((p) => p.draftTitle ?? p.title), ...uploaded.map((u) => u.title)],
    );

    const created: string[] = [];
    const usedVia = new Set<string>();
    for (const i of ranked) {
      if (created.length >= limit) break;
      const p = pool[i];
      // 같은 검색어에서 2개 금지 (12/05 첫 실행: "알 주머니" 2개)
      if (p.via.startsWith('구독:') ? false : usedVia.has(p.via)) continue;
      usedVia.add(p.via);
      // 유튜브에 이미 있으면 제외 (재업로드 판정 → 노출 0)
      const q = `${p.title.replace(/#\S+/g, '').trim().slice(0, 80)} ${p.uploader}`.trim();
      const dup = q ? youtubeDuplicate({ title: p.title, uploader: p.uploader || p.handle }, await this.youtube.searchAny(q, 8), titleSimilarity) : null;
      if (dup) {
        this.logger.log(`[world] 유튜브 중복으로 제외: @${p.handle} "${p.title.slice(0, 40)}" (${dup.reason})`);
        if (dup.reason.includes('크리에이터')) {
          await this.prisma.worldCreator.updateMany({ where: { platform: 'tiktok', handle: p.handle }, data: { youtubeRisk: `${dup.channelTitle} — ${dup.url}` } });
        }
        continue;
      }
      const draft = await this.content.draftFromMeta(thumbs[i], { title: p.title, description: p.description }, avoid).catch(() => null);
      if (draft) avoid.push(draft.title);
      const cr = await this.prisma.worldCreator.findUnique({ where: { platform_handle: { platform: 'tiktok', handle: p.handle } } });
      const auto = !!cr?.blanketPermission;
      const c = await this.prisma.worldCandidate.create({
        data: {
          videoUrl: p.url, title: p.title || '(제목 없음)', channelTitle: p.uploader || p.handle, channelUrl: p.uploaderUrl || `https://www.tiktok.com/@${p.handle}`,
          thumbnailUrl: p.thumbnail || null, views: p.views, keyword: p.via, sourceDescription: p.description, source: 'tiktok',
          draftTitle: draft?.title, draftScript: draft?.script, draftDescription: draft?.description, draftTags: draft?.tags ?? [],
          permitted: auto, permittedAt: auto ? new Date() : null,
        },
      });
      created.push(c.id);
    }
    this.logger.log(`[world] 틱톡 후보 ${created.length}개 추가 (풀 ${pool.length}, 새 크리에이터 ${newCreators}명)`);
    if (created.length) await this.notifyDiscord(created);
    return { added: created.length, creators: newCreators };
  }

  private async braveTikTok(q: string): Promise<string[]> {
    const key = this.config.get<string>('BRAVE_API_KEY');
    if (!key) return [];
    try {
      const r = await fetch(`https://api.search.brave.com/res/v1/web/search?count=20&q=${encodeURIComponent(`site:tiktok.com ${q}`)}`, {
        headers: { 'X-Subscription-Token': key, Accept: 'application/json' },
      });
      if (!r.ok) throw new Error(`Brave ${r.status}`);
      const j = (await r.json()) as { web?: { results?: { url: string }[] } };
      return (j.web?.results ?? []).map((x) => x.url).filter((u) => parseTikTokVideoUrl(u));
    } catch (e) {
      this.logger.warn(`[world] Brave 검색 실패 "${q}": ${e instanceof Error ? e.message : e}`);
      return [];
    }
  }

  // ─── 크리에이터 목록 ───
  creatorsList() {
    return this.prisma.worldCreator.findMany({ orderBy: [{ blanketPermission: 'desc' }, { createdAt: 'desc' }], take: 100 });
  }

  updateCreator(id: string, body: { blanketPermission?: boolean; active?: boolean }) {
    const data: { blanketPermission?: boolean; active?: boolean } = {};
    if (typeof body.blanketPermission === 'boolean') data.blanketPermission = body.blanketPermission;
    if (typeof body.active === 'boolean') data.active = body.active;
    return this.prisma.worldCreator.update({ where: { id }, data });
  }

  // 틱톡 프로필·영상 링크로 크리에이터 직접 등록
  async addCreator(input: string) {
    const v = parseTikTokVideoUrl(input);
    const handle = (v?.handle ?? input.match(/@([A-Za-z0-9._]+)/)?.[1] ?? input.replace(/^@/, '')).toLowerCase().trim();
    if (!/^[a-z0-9._]{2,}$/.test(handle)) return { ok: false, error: '틱톡 계정(@아이디) 또는 링크를 넣어주세요' };
    const c = await this.prisma.worldCreator.upsert({
      where: { platform_handle: { platform: 'tiktok', handle } },
      update: { active: true },
      create: { handle, profileUrl: `https://www.tiktok.com/@${handle}`, foundVia: '직접 등록' },
    });
    return { ok: true, id: c.id };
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
