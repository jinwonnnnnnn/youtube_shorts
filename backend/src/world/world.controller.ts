import { Body, Controller, Get, Header, Param, Patch, Post, Query } from '@nestjs/common';
import { WorldService } from './world.service';
import { WorldCandidatesService } from './world-candidates.service';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const page = (title: string, body: string) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><style>body{font-family:-apple-system,'Apple SD Gothic Neo',sans-serif;background:#18181b;color:#e4e4e7;margin:0;padding:24px 16px;display:flex;justify-content:center}
.c{max-width:440px;width:100%}h1{font-size:18px}p{color:#a1a1aa;font-size:14px;line-height:1.6}img{width:100%;border-radius:12px}
button{width:100%;padding:14px;border:0;border-radius:10px;font-size:16px;font-weight:700;color:#fff;background:#2563eb;cursor:pointer}button.r{background:#3f3f46}a{color:#93c5fd}</style></head>
<body><div class="c">${body}</div></body></html>`;

@Controller('world')
export class WorldController {
  constructor(private readonly world: WorldService, private readonly candidates: WorldCandidatesService) {}

  // POST /world/run — 2번 채널 영상 1개 즉시 제작·업로드 (커먼즈 자동)
  @Post('run')
  run() {
    return this.world.run();
  }

  // POST /world/run-illustrated — 일러스트 형식으로 1개 업로드 (12/22 형식 테스트)
  @Post('run-illustrated')
  runIllustrated() {
    return this.world.runIllustrated();
  }

  // ─── 대시보드용 ───
  @Get('candidates')
  list() {
    return this.candidates.list();
  }

  // 후보 찾기 — 틱톡 (검색 + 등록 크리에이터)
  @Post('candidates/discover')
  discover() {
    return this.candidates.discoverTikTok();
  }

  // ─── 크리에이터 ───
  @Get('creators')
  creators() {
    return this.candidates.creatorsList();
  }

  @Post('creators')
  addCreator(@Body() body: { input: string }) {
    return this.candidates.addCreator(String(body?.input ?? ''));
  }

  // {blanketPermission?: 전체 허락(새 영상 자동 예약), active?: 확인 대상 여부}
  @Patch('creators/:id')
  updateCreator(@Param('id') id: string, @Body() body: { blanketPermission?: boolean; active?: boolean }) {
    return this.candidates.updateCreator(id, body ?? {});
  }

  // 허락 체크·초안 수정 {permitted?, draftTitle?, draftScript?}
  @Patch('candidates/:id')
  update(@Param('id') id: string, @Body() body: { permitted?: boolean; draftTitle?: string; draftScript?: string }) {
    return this.candidates.update(id, body ?? {});
  }

  // 링크로 후보 추가 {url, note?} — 틱톡·인스타·더우인 (유튜브 링크는 거부)
  @Post('candidates/add')
  add(@Body() body: { url: string; note?: string }) {
    return this.candidates.addByUrl(String(body?.url ?? '').trim(), body?.note);
  }

  // 초안 없는 후보 초안 다시 쓰기
  @Post('candidates/redraft')
  redraft() {
    return this.candidates.redraftMissing();
  }

  // 예약 순서 변경 {ids: [...]} — 첫 번째가 다음 19:00
  @Post('queue')
  reorder(@Body() body: { ids: string[] }) {
    return this.candidates.reorder(Array.isArray(body?.ids) ? body.ids.filter((x) => typeof x === 'string') : []);
  }

  // 지금 바로 업로드 (허락 체크된 후보만)
  @Post('candidates/:id/upload')
  upload(@Param('id') id: string) {
    return this.candidates.upload(id);
  }

  @Post('candidates/:id/reject')
  reject(@Param('id') id: string) {
    return this.candidates.reject(id);
  }

  // ─── Discord 링크용 (서명 토큰 필요) ───
  // GET은 확인 화면만 — Discord 링크 미리보기가 GET을 자동 호출하므로 실제 변경은 버튼(POST)으로
  @Get('c/:id/:action')
  @Header('Content-Type', 'text/html; charset=utf-8')
  async confirm(@Param('id') id: string, @Param('action') action: string, @Query('t') t: string) {
    if ((action !== 'permit' && action !== 'reject') || !this.candidates.verify(id, action, t)) return page('잘못된 링크', '<h1>잘못된 링크예요</h1>');
    const c = await this.candidates.findOne(id);
    if (!c) return page('없음', '<h1>후보를 찾을 수 없어요</h1>');
    const permit = action === 'permit';
    return page(permit ? '업로드 예약' : '후보 제외', `
      ${c.thumbnailUrl ? `<img src="${esc(c.thumbnailUrl)}" alt="">` : ''}
      <h1>${esc(c.draftTitle ?? c.title)}</h1>
      <p>원본: <a href="${esc(c.videoUrl)}">${esc(c.title)}</a><br>원작자: <a href="${esc(c.channelUrl)}">${esc(c.channelTitle)}</a></p>
      ${c.draftScript ? `<p>대본 초안: ${esc(c.draftScript)}</p>` : ''}
      <form method="post" action="/world/c/${esc(id)}/${action}?t=${esc(t)}">
        <button class="${permit ? '' : 'r'}">${permit ? '📅 허락받았어요 → 업로드 예약' : '이 후보 제외하기'}</button>
      </form>`);
  }

  @Post('c/:id/:action')
  @Header('Content-Type', 'text/html; charset=utf-8')
  async act(@Param('id') id: string, @Param('action') action: string, @Query('t') t: string) {
    if ((action !== 'permit' && action !== 'reject') || !this.candidates.verify(id, action, t)) return page('잘못된 링크', '<h1>잘못된 링크예요</h1>');
    if (action === 'reject') {
      await this.candidates.reject(id);
      return page('제외됨', '<h1>제외했어요</h1><p>이 후보는 업로드되지 않아요.</p>');
    }
    await this.candidates.update(id, { permitted: true });
    const n = await this.candidates.queuePosition(id);
    return page('예약 완료', `<h1>📅 업로드 예약 완료</h1><p>매일 19:00에 하나씩 올라가요. 예약 순서: <b>${n}번째</b>.</p><p>순서 변경·제목·대본 수정은 대시보드 → 올인포월드 → 콘텐츠 승인에서 할 수 있어요.</p>`);
  }
}
