// 시청 유지율 요약 — 순수 함수 (retention-summary.spec.ts로 단위 테스트)
// 분석 에이전트가 "대본 길이 ↔ 유지율 ↔ 조회수" 관계를 근거로 개선안을 내도록 숫자를 정리한다.

export const SHORT_SCRIPT_MAX_CHARS = 260; // 현재 대본 규칙 상한 (SHORTS_SCRIPT_RULES: 180~260자)

export interface RetentionInput {
  views: number;
  viewsPerDay: number;
  avgViewPercentage?: number;
  avgViewDurationSec?: number;
  scriptChars?: number;
}

export interface BucketStats {
  count: number;
  avgViewPercentage: number | null;
  avgViewDurationSec: number | null;
  avgViews: number | null;
}

export interface RetentionSummary {
  measured: number;                  // 유지율 데이터가 있는 영상 수
  avgViewPercentage: number | null;
  avgViewDurationSec: number | null;
  shortScripts: BucketStats;         // 대본 ≤ 260자
  longScripts: BucketStats;          // 대본 > 260자
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

function bucket(vs: RetentionInput[]): BucketStats {
  const r = vs.filter((v) => v.avgViewPercentage != null);
  const p = mean(r.map((v) => v.avgViewPercentage!));
  const d = mean(r.map((v) => v.avgViewDurationSec ?? 0));
  const views = mean(vs.map((v) => v.views));
  return {
    count: vs.length,
    avgViewPercentage: p == null ? null : round1(p),
    avgViewDurationSec: d == null ? null : Math.round(d),
    avgViews: views == null ? null : Math.round(views),
  };
}

// 유지율이 측정된 영상만 대상으로 요약 (조회수 0 = 삭제/미집계 영상은 왜곡 방지로 제외)
export function summarizeRetention(videos: RetentionInput[]): RetentionSummary {
  const measured = videos.filter((v) => v.avgViewPercentage != null && v.views > 0);
  const all = bucket(measured);
  const withLen = measured.filter((v) => (v.scriptChars ?? 0) > 0);
  return {
    measured: measured.length,
    avgViewPercentage: all.avgViewPercentage,
    avgViewDurationSec: all.avgViewDurationSec,
    shortScripts: bucket(withLen.filter((v) => v.scriptChars! <= SHORT_SCRIPT_MAX_CHARS)),
    longScripts: bucket(withLen.filter((v) => v.scriptChars! > SHORT_SCRIPT_MAX_CHARS)),
  };
}
