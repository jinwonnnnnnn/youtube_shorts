// 2번 채널(해외 지식) 영상 계획 — 순수 함수 (world-plan.spec.ts로 테스트)

export interface WorldScene {
  query: string;   // Pexels 검색어 (영어, 구체적 장면)
}

export interface WorldStory {
  title: string;
  script: string;
  description: string;
  tags: string[];
  scenes: WorldScene[];
  fallbackQuery: string; // 장면 검색 실패 시 공통 검색어
}

// 오디오 길이를 장면 수로 나눔 — 마지막 장면이 나머지를 흡수, 장면당 최소 minSec (부족하면 장면 수를 줄임)
export function planSceneDurations(totalSec: number, sceneCount: number, minSec = 3): number[] {
  if (totalSec <= 0 || sceneCount <= 0) return [];
  const n = Math.max(1, Math.min(sceneCount, Math.floor(totalSec / minSec)));
  const base = Math.floor((totalSec / n) * 100) / 100;
  const out = Array.from({ length: n }, () => base);
  out[n - 1] = Math.round((totalSec - base * (n - 1)) * 100) / 100;
  return out;
}

// Claude 응답 JSON → WorldStory 검증 (필수 필드 누락·장면 부족이면 에러)
export function parseWorldStory(text: string): WorldStory {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) throw new Error('응답에 JSON 없음');
  const j = JSON.parse(m[0].replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, ''));
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const scenes = (Array.isArray(j.scenes) ? j.scenes : [])
    .map((s: unknown) => ({ query: str(typeof s === 'string' ? s : (s as { query?: unknown })?.query) }))
    .filter((s: WorldScene) => s.query);
  const story: WorldStory = {
    title: str(j.title).slice(0, 60),
    script: str(j.script),
    description: str(j.description),
    tags: (Array.isArray(j.tags) ? j.tags : []).map(str).filter(Boolean).slice(0, 15),
    scenes,
    fallbackQuery: str(j.fallbackQuery) || scenes[0]?.query || '',
  };
  if (!story.title || story.script.length < 80) throw new Error(`제목/대본 누락 (대본 ${story.script.length}자)`);
  if (story.scenes.length < 3) throw new Error(`장면 ${story.scenes.length}개 — 최소 3개`);
  return story;
}

// 자막 오버레이 SVG (1080×1920 투명 배경) — 상단 제목 고정 + 하단 자막
export function overlaySvg(opts: { title: string; caption: string; progress: number; W?: number; H?: number }): string {
  const W = opts.W ?? 1080, H = opts.H ?? 1920;
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const wrap = (s: string, max: number, lines: number) => {
    const words = s.replace(/\s+/g, ' ').trim().split(' ');
    const out: string[] = [];
    let cur = '';
    for (const w of words) {
      if ((cur + ' ' + w).trim().length > max && cur) { out.push(cur); cur = w; } else cur = (cur + ' ' + w).trim();
    }
    if (cur) out.push(cur);
    return out.slice(0, lines);
  };
  const font = `font-family="'Noto Sans KR','Apple SD Gothic Neo',sans-serif" font-weight="900" text-anchor="middle" paint-order="stroke" stroke="black"`;
  const titleLines = wrap(opts.title, 13, 2);
  const titleFs = 78, titleTop = 230;
  const title = titleLines.map((l, i) =>
    `<text x="${W / 2}" y="${titleTop + i * (titleFs + 18)}" font-size="${titleFs}" fill="${i === 0 ? '#ffffff' : '#ffd84d'}" stroke-width="14" ${font}>${esc(l)}</text>`).join('');
  const capLines = wrap(opts.caption, 14, 2);
  const capFs = 70, capTop = 1430;
  const cap = capLines.map((l, i) =>
    `<text x="${W / 2}" y="${capTop + i * (capFs + 16)}" font-size="${capFs}" fill="#ffffff" stroke-width="12" ${font}>${esc(l)}</text>`).join('');
  const barW = Math.max(12, Math.round((W - 64) * Math.min(1, Math.max(0, opts.progress))));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">` +
    `<defs><linearGradient id="t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0.55"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient></defs>` +
    `<rect x="0" y="0" width="${W}" height="460" fill="url(#t)"/>` +
    title + cap +
    `<rect x="32" y="${H - 40}" width="${barW}" height="8" rx="4" fill="#ffd84d"/></svg>`;
}
