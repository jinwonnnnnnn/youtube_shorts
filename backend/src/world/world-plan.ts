// 2번 채널(해외 지식) 영상 계획 — 순수 함수 (world-plan.spec.ts로 테스트)

import type { CommonsClip } from './commons';

// 영상 먼저 고르고 그 영상을 설명하는 대본 (12/01 — Pexels 스톡 → 커먼즈 실제 장면)
export interface WorldStory {
  title: string;
  script: string;
  description: string;
  tags: string[];
  clip: CommonsClip;
}

const jsonOf = (text: string, open: '{' | '[') => {
  const m = text.match(open === '{' ? /\{[\s\S]*\}/ : /\[[\s\S]*\]/);
  if (!m) throw new Error('응답에 JSON 없음');
  return JSON.parse(m[0].replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, ''));
};
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

// 1단계 응답: 커먼즈 검색어 목록 (영어, 중복 제거, 최대 max개)
export function parseKeywords(text: string, max = 12): string[] {
  const arr = jsonOf(text, '[');
  if (!Array.isArray(arr)) throw new Error('검색어 배열 아님');
  return [...new Set(arr.map(str).filter((s) => s && /^[\x20-\x7E]+$/.test(s)))].slice(0, max);
}

// 2단계 응답: 후보 번호 선택 + 그 영상에 대한 대본 (-1이면 전부 부적합)
export function parseWorldPick(text: string, candidates: CommonsClip[]): WorldStory {
  const j = jsonOf(text, '{');
  const idx = Number(j.pick);
  if (!Number.isInteger(idx) || idx < 0 || idx >= candidates.length) throw new Error(`적합한 영상 없음 (pick=${j.pick})`);
  const story: WorldStory = {
    title: str(j.title).slice(0, 60),
    script: str(j.script),
    description: str(j.description),
    tags: (Array.isArray(j.tags) ? j.tags : []).map(str).filter(Boolean).slice(0, 15),
    clip: candidates[idx],
  };
  if (!story.title || story.script.length < 80) throw new Error(`제목/대본 누락 (대본 ${story.script.length}자)`);
  return story;
}

// 자막 오버레이 SVG (1080×1920 투명 배경) — 상단 제목 고정 + 하단 자막
// caption: 이미 나눈 줄 배열(caption-split.balanceLines) 권장 — 문자열이면 단순 줄바꿈
export function overlaySvg(opts: { title: string | string[]; caption: string | string[]; progress: number; W?: number; H?: number }): string {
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
  const titleLines = Array.isArray(opts.title) ? opts.title.slice(0, 2) : wrap(opts.title, 13, 2);
  const titleFs = 78, titleTop = 230;
  const title = titleLines.map((l, i) =>
    `<text x="${W / 2}" y="${titleTop + i * (titleFs + 18)}" font-size="${titleFs}" fill="${i === 0 ? '#ffffff' : '#ffd84d'}" stroke-width="14" ${font}>${esc(l)}</text>`).join('');
  const capLines = Array.isArray(opts.caption) ? opts.caption.slice(0, 2) : wrap(opts.caption, 14, 2);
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
