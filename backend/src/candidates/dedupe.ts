// 중복 소재 판별 — 순수 함수 (DB·Nest 의존 없음 → dedupe.spec.ts로 단위 테스트)
//
// 판별 3겹 (+ 후보 선별 프롬프트의 의미 중복 지시):
//  1. URL      — 텍스트 썰(월드스토리뱅크·검색)은 "URL 1개 = 썰 1개"
//  2. 본문 키   — 본문 앞 60자(공백·문장부호 제거)가 같으면 같은 썰
//  3. 제목 유사도 — 짤 OCR 문장이 매번 달라 1·2를 빠져나가는 경우 (11/17: "호떡→삼겹살" 재등장)
//     실제 제목 쌍으로 보정: 임계 0.5에서 중복 4/7 검출, 비중복 오탐 0/6 (비중복 최대 0.35)

export const TEXT_SOURCES = new Set(['월드스토리뱅크', '검색']);
export const TITLE_SIM_THRESHOLD = 0.5;

export function normUrl(u?: string | null): string {
  if (!u) return '';
  try {
    const url = new URL(u);
    const host = url.hostname.replace(/^(www|m)\./, '');
    return `${host}${url.pathname.replace(/\/+$/, '')}${url.search}`.toLowerCase();
  } catch {
    return u.trim().replace(/\/+$/, '').toLowerCase();
  }
}

export function textKey(t?: string | null): string {
  return (t ?? '').replace(/[\s\p{P}\p{S}]/gu, '').slice(0, 60);
}

// 제목 비교용 정규화 — ㅋㅋ·이모지·문장부호와 "썰/레전드/반전" 같은 상투어 제거
const TITLE_FILLER = /(썰|레전드|반전|실화임|결말|충격|정체|이유)/g;
export function titleKey(t?: string | null): string {
  return (t ?? '')
    .replace(/[ㄱ-ㅎㅏ-ㅣ]+/g, '')
    .replace(TITLE_FILLER, '')
    .replace(/[\s\p{P}\p{S}]/gu, '');
}

function bigrams(s: string): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i < s.length - 1; i++) out.add(s.slice(i, i + 2));
  return out;
}

// Dice 계수 (0~1) — 글자 바이그램 기준
export function titleSimilarity(a?: string | null, b?: string | null): number {
  const A = bigrams(titleKey(a));
  const B = bigrams(titleKey(b));
  if (A.size === 0 || B.size === 0) return 0;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return (2 * inter) / (A.size + B.size);
}

export interface CandidateLike {
  title?: string | null;
  sourceUrl?: string | null;
  source?: string | null;
  storyText?: string | null;
}

// "이미 쓴 소재" 집합 — 업로드(게시·삭제 포함) + 사용된 후보에서 만든다
export interface UsedContext {
  urls: Set<string>;  // 텍스트 썰 URL (normUrl)
  keys: Set<string>;  // 본문 키 (textKey)
  titles: string[];   // 제목 (titleSimilarity 비교)
}

export function isDuplicate(c: CandidateLike, ctx: UsedContext): boolean {
  if (TEXT_SOURCES.has(c.source ?? '') && ctx.urls.has(normUrl(c.sourceUrl))) return true;
  const k = textKey(c.storyText);
  if (k.length >= 20 && ctx.keys.has(k)) return true;
  if (c.title && ctx.titles.some((t) => titleSimilarity(c.title, t) >= TITLE_SIM_THRESHOLD)) return true;
  return false;
}

// 큐를 오래된 순으로 훑어 중복을 분리. 살아남은 후보는 이후 후보의 비교 대상에 추가 (큐 내 후순위 중복 제거)
// ctx는 복사해서 사용 — 호출자 집합을 변경하지 않음
export function splitQueue<T extends CandidateLike>(queue: T[], ctx: UsedContext): { keep: T[]; dups: T[] } {
  const local: UsedContext = { urls: new Set(ctx.urls), keys: new Set(ctx.keys), titles: [...ctx.titles] };
  const keep: T[] = [];
  const dups: T[] = [];
  for (const c of queue) {
    if (isDuplicate(c, local)) { dups.push(c); continue; }
    keep.push(c);
    if (TEXT_SOURCES.has(c.source ?? '')) local.urls.add(normUrl(c.sourceUrl));
    const k = textKey(c.storyText);
    if (k.length >= 20) local.keys.add(k);
    if (c.title) local.titles.push(c.title);
  }
  return { keep, dups };
}
