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

// 응답에서 첫 번째 완결된 JSON 객체/배열만 추출 — 뒤에 덧붙인 설명 속 괄호 때문에 깨지던 문제(12/03 초안 2개 실패) 방지
export function extractJson(text: string, open: '{' | '['): string {
  const close = open === '{' ? '}' : ']';
  const start = text.indexOf(open);
  if (start < 0) throw new Error('응답에 JSON 없음');
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === open) depth++;
    else if (ch === close && --depth === 0) return text.slice(start, i + 1);
  }
  throw new Error('JSON이 닫히지 않음');
}

const jsonOf = (text: string, open: '{' | '[') =>
  JSON.parse(extractJson(text, open).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, ''));
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

// 올인포월드 주제 풀 — 12/03 레퍼런스(임팩트파일) 실제 조회수 기반으로 재구성
// 잘 된 것(100만~600만): 정체 미스터리·바다 생물·보는 맛 있는 손작업·"왜 굳이" 관습·생활 꿀템·"사실은 ~"·한국과 비교
// 약했던 것(1~2만): 설명형 과학·기계 원리 → 과학·우주 단독 주제 제외
export const WORLD_TOPICS: { name: string; hint: string }[] = [
  { name: '정체 미스터리', hint: '"이게 뭐지?" 싶은 물체·생물·현상의 정체 (예: whale placenta floating, strange sea creature found, mysterious object beach)' },
  { name: '바다·동물 행동', hint: '바다 생물·동물의 이해 안 되는 행동 (예: bait ball fish, octopus camouflage, crab molting)' },
  { name: '손작업·장인', hint: '보는 맛 있는 손작업·전통 공예 과정 (예: grass mat weaving, dry stone wall building, reed thatching roof)' },
  { name: '왜 굳이 관습', hint: '해외의 상식과 다른 관습·직업·금지된 전통 (예: oiran walk, old stones reuse, unusual job)' },
  { name: '생활 꿀템·발명', hint: '처음 보는 기발한 도구·응급 제품·시공 기술 (예: leak repair patch, stamped concrete, clever kitchen tool)' },
  { name: '보이는 것과 다름', hint: '보이는 것과 실제가 다른 것, 착시·위장 (예: concrete that looks like brick, fake food display making, camouflage)' },
  { name: '한국과 다른 해외 생활', hint: '한국엔 없거나 사라졌는데 해외엔 있는 것 (예: thatched cottage england, frogs in vineyard, rural life abroad)' },
  { name: '해외 음식 과정', hint: '해외 음식·식재료가 만들어지는 신기한 과정 (예: hand pulled noodles, cheese wheel, salt harvesting)' },
];

// 커먼즈 자동 업로드용 — 커먼즈에 실제로 영상이 많은 넓은 주제 (12/11: 틱톡용 패턴 주제로 커먼즈를 검색해 후보 1개 → 2일 연속 업로드 실패)
export const COMMONS_TOPICS: { name: string; hint: string }[] = [
  { name: '자연 현상', hint: '화산·간헐천·빙하·폭포·번개·사막 (예: lava flow, geyser eruption, glacier calving)' },
  { name: '동물·바다', hint: '동물 행동·바다 생물 (예: starling murmuration, octopus, honey bees, dolphins)' },
  { name: '전통 공예·장인', hint: '대장간·유리공예·도자기·베틀·목공 (예: blacksmith forging, glassblowing, pottery wheel)' },
  { name: '기계·공학', hint: '오래된 기계·건설·교통 (예: steam locomotive, bridge construction, hydraulic press)' },
  { name: '우주·과학', hint: 'NASA 영상·과학 실험 (예: rocket launch, space station, ferrofluid)' },
  { name: '세계 문화·축제', hint: '축제·전통 의식·시장 (예: lantern festival, folk dance, floating market)' },
];

// 검색어가 모자랄 때 섞는 검증된 커먼즈 검색어 (각각 재사용 가능 영상이 여러 개 있음, 12/01·12/02 실측)
export const COMMONS_FALLBACK_KEYWORDS = [
  'volcano eruption', 'geyser', 'blacksmith', 'glassblowing', 'rocket launch', 'lava flow', 'salt flat',
  'waterfall', 'starling murmuration', 'honey bees', 'pottery wheel', 'steam locomotive', 'glacier', 'jellyfish',
];

// 이번 실행에 쓸 주제 n개 — 매번 무작위 (rand 주입 가능: 테스트용)
export function pickTopics(n: number, rand: () => number = Math.random, from: { name: string; hint: string }[] = WORLD_TOPICS): { name: string; hint: string }[] {
  const pool = [...from];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, Math.min(n, pool.length));
}

// 1단계 응답(주제별): {"주제": ["kw", ...]} → [{topic, q}] (주제 번갈아가며 섞음)
export function parseTopicKeywords(text: string, max = 12): { topic: string; q: string }[] {
  const j = jsonOf(text, '{');
  const lists = Object.entries(j as Record<string, unknown>).map(([topic, arr]) => ({
    topic,
    qs: (Array.isArray(arr) ? arr : []).map(str).filter((q) => q && /^[\x20-\x7E]+$/.test(q)),
  }));
  const out: { topic: string; q: string }[] = [];
  const seen = new Set<string>();
  for (let round = 0; out.length < max && lists.some((l) => l.qs.length > round); round++) {
    for (const l of lists) {
      const q = l.qs[round];
      if (q && !seen.has(q.toLowerCase()) && out.length < max) { seen.add(q.toLowerCase()); out.push({ topic: l.topic, q }); }
    }
  }
  return out;
}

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
// place: 위치 배지("스코틀랜드"), fact: 이 구간에 띄울 팩트 카드 (12/22 재가공: 원본에 없는 정보 추가)
export function overlaySvg(opts: { title: string | string[]; caption: string | string[]; progress: number; W?: number; H?: number; place?: string; fact?: string }): string {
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
  // 위치 배지 — 제목 아래, 영상 위
  const placeTxt = (opts.place ?? '').trim().slice(0, 14);
  const placeW = placeTxt ? 90 + placeTxt.length * 40 : 0;
  const place = placeTxt
    ? `<g><rect x="${(W - placeW) / 2}" y="392" width="${placeW}" height="66" rx="33" fill="#1e6fd9"/>` +
      `<circle cx="${(W - placeW) / 2 + 40}" cy="425" r="11" fill="#ffffff"/><circle cx="${(W - placeW) / 2 + 40}" cy="425" r="4" fill="#1e6fd9"/>` +
      `<text x="${(W - placeW) / 2 + 62}" y="439" font-size="40" fill="#ffffff" font-family="'Noto Sans KR','Apple SD Gothic Neo',sans-serif" font-weight="800">${esc(placeTxt)}</text></g>`
    : '';
  // 팩트 카드 — 영상 아래쪽, 자막 위
  // 영상 아래쪽(자막 위)에 겹치지 않게: 카드 하단 1310 (자막 첫 줄 상단 ~1370)
  const factLines = opts.fact ? wrap(opts.fact, 19, 2) : [];
  const factH = factLines.length ? 40 + factLines.length * 58 : 0;
  const factBottom = 1310;
  const fact = factLines.length
    ? `<g><rect x="80" y="${factBottom - factH}" width="${W - 160}" height="${factH}" rx="26" fill="#ffd84d"/>` +
      factLines.map((l, i) => `<text x="${W / 2}" y="${factBottom - factH + 66 + i * 58}" font-size="46" fill="#14213d" text-anchor="middle" font-family="'Noto Sans KR','Apple SD Gothic Neo',sans-serif" font-weight="900">${esc(l)}</text>`).join('') + `</g>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">` +
    `<defs><linearGradient id="t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0.55"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient></defs>` +
    `<rect x="0" y="0" width="${W}" height="460" fill="url(#t)"/>` +
    title + place + fact + cap +
    `<rect x="32" y="${H - 40}" width="${barW}" height="8" rx="4" fill="#ffd84d"/></svg>`;
}

// ─── 하이라이트 구간 (12/15 사용자: 원본 그대로는 밋밋 → 가장 움직임 많은 구간) ───
// ffmpeg metadata=print 출력 → [{t, s}] (t초, 장면 변화 점수 0~1)
export function parseSceneScores(text: string): { t: number; s: number }[] {
  const out: { t: number; s: number }[] = [];
  let t: number | null = null;
  for (const line of text.split('\n')) {
    const mt = line.match(/pts_time:([\d.]+)/);
    if (mt) { t = Number(mt[1]); continue; }
    const ms = line.match(/lavfi\.scene_score=([\d.]+)/);
    if (ms && t !== null) { out.push({ t, s: Number(ms[1]) }); t = null; }
  }
  return out;
}

// 길이 len초 창 중 움직임 점수 합이 가장 큰 시작 시각 (0.5초 단위, 앞 skip초는 타이틀·흔들림 회피)
// 원본이 len보다 짧거나 점수가 없으면 0
export function bestWindow(scores: { t: number; s: number }[], clipDur: number, len: number, skip = 1): number {
  if (!scores.length || clipDur <= len + skip) return 0;
  let best = skip, bestSum = -1;
  for (let st = skip; st + len <= clipDur; st += 0.5) {
    const sum = scores.reduce((a, x) => (x.t >= st && x.t < st + len ? a + x.s : a), 0);
    if (sum > bestSum) { bestSum = sum; best = st; }
  }
  return Math.round(best * 10) / 10;
}

// ─── 원본에 새겨진 자막 흐리게 (12/15 사용자: 원래 자막 있는 영상은 지우고 가져오기) ───
// 완전 삭제(인페인팅)는 무겁고 불안정 → 위치를 찾아 강한 블러 + 우리 한국어 자막. 워터마크·크리에이터 아이디는 건드리지 않음
export interface Box { x: number; y: number; w: number; h: number } // 0~1 비율

// Claude 응답 {"boxes":[{x,y,w,h}]} → 정리 (0~1로 자르고, 너무 작거나 화면 절반 넘는 박스 제외)
export function parseCaptionBoxes(text: string): Box[] {
  let j: { boxes?: unknown };
  try { j = jsonOf(text, '{'); } catch { return []; }
  const raw = Array.isArray(j.boxes) ? j.boxes : [];
  const c = (v: unknown) => Math.min(1, Math.max(0, Number(v) || 0));
  return raw.map((b: any) => {
    const x = c(b?.x), y = c(b?.y);
    return { x, y, w: Math.min(c(b?.w), 1 - x), h: Math.min(c(b?.h), 1 - y) };
  }).filter((b: Box) => b.w * b.h >= 0.003 && b.w * b.h <= 0.5);
}

// 여러 장면의 박스를 겹치는 것끼리 합침 (자막은 장면마다 같은 자리에 나오므로 합쳐서 한두 개로) — 최대 3개
export function mergeBoxes(boxes: Box[], pad = 0.015): Box[] {
  const out: Box[] = [];
  const overlap = (a: Box, b: Box) => a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;
  for (const b of boxes) {
    const hit = out.find((o) => overlap(o, b));
    if (hit) {
      const x1 = Math.min(hit.x, b.x), y1 = Math.min(hit.y, b.y);
      const x2 = Math.max(hit.x + hit.w, b.x + b.w), y2 = Math.max(hit.y + hit.h, b.y + b.h);
      Object.assign(hit, { x: x1, y: y1, w: x2 - x1, h: y2 - y1 });
    } else out.push({ ...b });
  }
  return out.slice(0, 3).map((b) => {
    const x = Math.max(0, b.x - pad), y = Math.max(0, b.y - pad);
    return { x, y, w: Math.min(1 - x, b.w + 2 * pad), h: Math.min(1 - y, b.h + 2 * pad) };
  });
}

// ffmpeg 필터: 입력 라벨 in → 박스 영역마다 강한 블러를 덮어 out 라벨로
export function blurBoxesFilter(boxes: Box[], inLabel: string, outLabel: string): string {
  if (!boxes.length) return `[${inLabel}]null[${outLabel}]`;
  const f = (n: number) => n.toFixed(4);
  const parts: string[] = [];
  let cur = inLabel;
  boxes.forEach((b, i) => {
    const next = i === boxes.length - 1 ? outLabel : `bb${i}`;
    parts.push(`[${cur}]split=2[bm${i}][bc${i}]`);
    parts.push(`[bc${i}]crop=trunc(iw*${f(b.w)}/2)*2:trunc(ih*${f(b.h)}/2)*2:iw*${f(b.x)}:ih*${f(b.y)},boxblur=20:3[bk${i}]`);
    parts.push(`[bm${i}][bk${i}]overlay=main_w*${f(b.x)}:main_h*${f(b.y)}[${next}]`);
    cur = next;
  });
  return parts.join(';');
}

// 팩트 카드 배치: 자막 구간 중 영상 40%·70% 지점에 가장 가까운 구간에 하나씩 (같은 구간 중복 금지)
export function placeFacts(chunks: { start: number; end: number }[], total: number, facts: string[]): Map<number, string> {
  const out = new Map<number, string>();
  [0.4, 0.7].forEach((ratio, k) => {
    const f = facts[k];
    if (!f || !chunks.length) return;
    const t = total * ratio;
    let best = -1, bestD = Infinity;
    chunks.forEach((c, i) => {
      if (out.has(i) || i === 0) return; // 첫 구간(훅)엔 안 띄움
      const d = Math.abs((c.start + c.end) / 2 - t);
      if (d < bestD) { bestD = d; best = i; }
    });
    if (best >= 0) out.set(best, f);
  });
  return out;
}

// Claude 응답 {"place":"…","facts":["…","…"]} → 정리 (없으면 빈 값)
export function parseEnrich(text: string): { place: string; facts: string[] } {
  try {
    const j = jsonOf(text, '{');
    return { place: str(j.place).slice(0, 14), facts: (Array.isArray(j.facts) ? j.facts : []).map(str).filter(Boolean).slice(0, 2).map((f: string) => f.slice(0, 30)) };
  } catch { return { place: '', facts: [] }; }
}
