// 실험 비교 + 급락 감지 — 순수 함수 (experiments.spec.ts로 단위 테스트)
// 분석 에이전트가 "무엇을 바꾼 뒤 조회수가 떨어졌는지"를 먼저 찾아 제안하게 하기 위함
// (11/17~19: 그림체·목소리 변경 후 3연속 급락을 사용자가 먼저 발견 → 에이전트가 먼저 알렸어야 함)

export interface VariantVideo {
  title: string;
  views: number;
  daysOld: number;
  uploadedAt: string;
  visualStyle?: string | null;
  voice?: string | null;
  scriptChars?: number;
}

export interface VariantStats {
  key: string;            // "그림체 / 목소리"
  visualStyle: string;
  voice: string;
  count: number;
  medianViews: number;
}

export interface Regression {
  recentMedian: number;
  baselineMedian: number;
  ratio: number;          // recent / baseline
  recent: { title: string; views: number; visualStyle: string; voice: string }[];
  changed: string[];      // 최근 구간에서 달라진 요인 (원인 후보)
}

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};
const mode = (xs: string[]) => {
  const c = new Map<string, number>();
  for (const x of xs) c.set(x, (c.get(x) ?? 0) + 1);
  return [...c.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '?';
};
const lenBucket = (n?: number) => (n == null ? '?' : n <= 260 ? '짧은 대본(≤260자)' : '긴 대본(>260자)');
// 업로드 1일 미만은 아직 노출이 덜 돼 비교에서 제외 (공정성)
const mature = (vs: VariantVideo[], minAgeDays: number) =>
  vs.filter((v) => v.daysOld >= minAgeDays && v.views > 0).sort((a, b) => +new Date(b.uploadedAt) - +new Date(a.uploadedAt));

export function summarizeVariants(videos: VariantVideo[], minAgeDays = 1): VariantStats[] {
  const groups = new Map<string, VariantVideo[]>();
  for (const v of mature(videos, minAgeDays)) {
    if (!v.visualStyle && !v.voice) continue; // 기록 없는 과거 영상은 비교 불가
    const key = `${v.visualStyle ?? '?'} / ${v.voice ?? '?'}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(v);
  }
  return [...groups.entries()]
    .map(([key, vs]) => ({
      key,
      visualStyle: vs[0].visualStyle ?? '?',
      voice: vs[0].voice ?? '?',
      count: vs.length,
      medianViews: median(vs.map((v) => v.views)),
    }))
    .sort((a, b) => b.medianViews - a.medianViews);
}

// 최근 N개 중앙값이 그 이전 M개 중앙값의 threshold 미만이면 급락
export function detectRegression(
  videos: VariantVideo[],
  opts: { recent?: number; baseline?: number; threshold?: number; minAgeDays?: number } = {},
): Regression | null {
  const { recent = 3, baseline = 10, threshold = 0.5, minAgeDays = 1 } = opts;
  const vs = mature(videos, minAgeDays);
  if (vs.length < recent + 3) return null; // 비교할 기준 영상 부족
  const r = vs.slice(0, recent);
  const b = vs.slice(recent, recent + baseline);
  const recentMedian = median(r.map((v) => v.views));
  const baselineMedian = median(b.map((v) => v.views));
  if (baselineMedian <= 0) return null;
  const ratio = Math.round((recentMedian / baselineMedian) * 100) / 100;
  if (ratio >= threshold) return null;

  const changed: string[] = [];
  const cmp = (label: string, f: (v: VariantVideo) => string | null | undefined) => {
    const rv = r.map(f).filter((x): x is string => !!x && x !== '?');
    const bv = b.map(f).filter((x): x is string => !!x && x !== '?');
    if (!rv.length || !bv.length) return;
    const rm = mode(rv);
    const bm = mode(bv);
    if (rm !== bm) changed.push(`${label}: ${bm} → ${rm}`);
  };
  cmp('그림체', (v) => v.visualStyle);
  cmp('목소리', (v) => v.voice);
  cmp('대본 길이', (v) => lenBucket(v.scriptChars));

  return {
    recentMedian,
    baselineMedian,
    ratio,
    recent: r.map((v) => ({ title: v.title, views: v.views, visualStyle: v.visualStyle ?? '?', voice: v.voice ?? '?' })),
    changed,
  };
}

// ─── 이미 조치된 변경 판별 (LLM이 프롬프트 지시를 무시하고 재제안하는 문제 → 코드로 거름) ───

export interface CurrentSettings {
  visualStyle: string;              // 현재 운영 그림체
  voice: string;                    // 현재 운영 목소리 라벨 (TTS가 기록하는 형식과 동일)
  secrets: Record<string, string>;  // 현재 설정값 (fly secrets 키 → 값, 기본값 포함)
}

// 급락 원인 요인(그림체·목소리) 중 이미 급락 이전 값으로 되돌려진 것
export function revertedFactors(r: Regression, current: CurrentSettings): string[] {
  const out: string[] = [];
  for (const c of r.changed) {
    const m = c.match(/^(그림체|목소리): (.+) → (.+)$/);
    if (!m) continue;
    const [, label, before] = m;
    const now = label === '그림체' ? current.visualStyle : current.voice;
    if (now === before) out.push(`${label} ${before}로 복귀됨`);
  }
  return out;
}

// 제안의 action이 `fly secrets set K=V …`이고 모든 K=V가 이미 현재값이면 중복 제안
export function isAlreadyApplied(action: string, current: CurrentSettings): boolean {
  if (!/fly secrets set/.test(action)) return false;
  const pairs = [...action.matchAll(/([A-Z][A-Z0-9_]+)=([^\s`'"]+)/g)];
  if (!pairs.length) return false;
  return pairs.every(([, k, v]) => (current.secrets[k] ?? '').toLowerCase() === v.toLowerCase());
}
